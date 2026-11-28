"""Tests for :mod:`innoventry_sync.store` using an isolated SQLite database."""
from __future__ import annotations

import json
import tempfile
import unittest
from pathlib import Path

from innoventry_sync.store import ApplyResult, Store, canonical_json, record_hash


CHANGES_ZERO = {"new": 0, "updated": 0, "unchanged": 0, "removed": 0}


class CanonicalJsonTests(unittest.TestCase):
    def test_canonical_json_and_record_hash_are_stable_for_key_order(self) -> None:
        first = {"b": 1, "a": "é", "n": None}
        reordered = {"n": None, "a": "é", "b": 1}

        self.assertEqual(canonical_json(first), '{"a":"é","b":1,"n":null}')
        self.assertEqual(canonical_json(first), canonical_json(reordered))
        self.assertEqual(record_hash(first), record_hash(reordered))
        self.assertNotEqual(record_hash(first), record_hash({**first, "b": 2}))


class StoreTests(unittest.TestCase):
    def setUp(self) -> None:
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.tmp = Path(tmp.name)
        self.store = Store(self.tmp / "agent.db")

    def _snapshot(self, snapshot_id: str, archive_sha256: str, imported_at: str) -> dict:
        return {
            "id": snapshot_id,
            "company": "Test Company",
            "folder": "backup-1",
            "archive_sha256": archive_sha256,
            "dump_sha256": f"dump-{archive_sha256}",
            "source_path": str(self.tmp / "source.zip"),
            "mirrored_path": str(self.tmp / "mirror"),
            "counts": {"customers": 2},
            "diagnostics": {"totals": {"sales": 0.0}},
            "warnings": [],
            "imported_at": imported_at,
        }

    def _customer(self, source_id: str, name: str) -> dict:
        return {
            "source_id": source_id,
            "name": name,
            "source_modified_at": "2026-01-01T00:00:00+00:00",
        }

    def test_apply_batch_detects_new_unchanged_updated_and_removed(self) -> None:
        snap1 = self._snapshot("snap-1", "sha-1", "2026-01-01T00:00:00+00:00")
        acme = self._customer("1", "Acme")
        beta = self._customer("2", "Beta")

        result1 = self.store.apply_batch(
            snapshot=snap1,
            entities={"customers": [acme, beta]},
            deleted_entities={"customers"},
        )
        self.assertIsInstance(result1, ApplyResult)
        self.assertTrue(result1.new_snapshot)
        self.assertEqual(result1.counts, {"customers": 2})
        self.assertEqual(
            result1.changes,
            {"new": 2, "updated": 0, "unchanged": 0, "removed": 0},
        )

        snap2 = self._snapshot("snap-2", "sha-2", "2026-01-02T00:00:00+00:00")
        result2 = self.store.apply_batch(
            snapshot=snap2,
            entities={"customers": [acme, {**beta, "name": "Beta Updated"}]},
            deleted_entities={"customers"},
        )
        self.assertTrue(result2.new_snapshot)
        self.assertEqual(result2.counts, {"customers": 2})
        self.assertEqual(
            result2.changes,
            {"new": 0, "updated": 1, "unchanged": 1, "removed": 0},
        )

        snap3 = self._snapshot("snap-3", "sha-3", "2026-01-03T00:00:00+00:00")
        result3 = self.store.apply_batch(
            snapshot=snap3,
            entities={"customers": [acme]},
            deleted_entities={"customers"},
        )
        self.assertEqual(result3.counts, {"customers": 1})
        self.assertEqual(
            result3.changes,
            {"new": 0, "updated": 0, "unchanged": 1, "removed": 1},
        )

        snap4 = self._snapshot("snap-4", "sha-4", "2026-01-04T00:00:00+00:00")
        result4 = self.store.apply_batch(
            snapshot=snap4,
            entities={"customers": [acme, self._customer("2", "Beta Returning")]},
            deleted_entities={"customers"},
        )
        self.assertEqual(result4.counts, {"customers": 2})
        self.assertEqual(
            result4.changes,
            {"new": 0, "updated": 1, "unchanged": 1, "removed": 0},
        )

        with self.store.connection() as conn:
            rows = conn.execute(
                "SELECT source_id, source_hash, is_deleted, last_seen_snapshot FROM records"
                " WHERE entity='customers' ORDER BY source_id"
            ).fetchall()
            self.assertEqual([r["source_id"] for r in rows], ["1", "2"])
            self.assertEqual([r["is_deleted"] for r in rows], [0, 0])
            self.assertEqual([r["last_seen_snapshot"] for r in rows], ["snap-4", "snap-4"])
            self.assertEqual(
                [r["source_hash"] for r in rows],
                [record_hash(acme), record_hash(self._customer("2", "Beta Returning"))],
            )
            change_types = [
                r["change_type"]
                for r in conn.execute("SELECT change_type FROM changes ORDER BY id")
            ]
            self.assertEqual(
                change_types,
                ["new", "new", "updated", "removed", "updated"],
            )

    def test_checksum_lookup_and_snapshot_idempotency(self) -> None:
        snapshot = self._snapshot("snap-1", "sha-1", "2026-01-01T00:00:00+00:00")
        self.assertIsNone(self.store.has_snapshot(snapshot["archive_sha256"]))
        self.assertIsNone(self.store.get_snapshot(snapshot["id"]))

        first = self.store.apply_batch(
            snapshot=snapshot,
            entities={"customers": [self._customer("1", "Acme")]},
            deleted_entities=set(),
        )
        self.assertTrue(first.new_snapshot)

        found = self.store.has_snapshot(snapshot["archive_sha256"])
        self.assertIsNotNone(found)
        self.assertEqual(found["id"], snapshot["id"])
        self.assertEqual(found["status"], "imported")
        self.assertEqual(json.loads(found["counts_json"]), {"customers": 2})
        self.assertEqual(
            self.store.get_snapshot(snapshot["id"])["archive_sha256"],
            "sha-1",
        )

        again = self.store.apply_batch(
            snapshot=snapshot,
            entities={"customers": [self._customer("999", "Should Not Appear")]},
            deleted_entities={"customers"},
        )
        self.assertIsInstance(again, ApplyResult)
        self.assertFalse(again.new_snapshot)
        self.assertEqual(again.counts, {})
        self.assertEqual(again.changes, CHANGES_ZERO)

        with self.store.connection() as conn:
            self.assertEqual(
                conn.execute("SELECT COUNT(*) c FROM records").fetchone()["c"], 1
            )
            self.assertEqual(
                conn.execute("SELECT COUNT(*) c FROM outbox").fetchone()["c"], 1
            )
            self.assertEqual(
                conn.execute("SELECT COUNT(*) c FROM changes").fetchone()["c"], 1
            )
            self.assertEqual(
                conn.execute("SELECT COUNT(*) c FROM snapshots").fetchone()["c"], 1
            )

    def test_outbox_pending_sent_and_failed(self) -> None:
        snapshot = self._snapshot("snap-1", "sha-1", "2026-01-01T00:00:00+00:00")
        self.store.apply_batch(
            snapshot=snapshot,
            entities={
                "customers": [
                    self._customer("1", "Acme"),
                    self._customer("2", "Beta"),
                ]
            },
            deleted_entities=set(),
        )

        pending = self.store.pending_outbox()
        self.assertEqual([r["source_id"] for r in pending], ["1", "2"])
        self.assertEqual(json.loads(pending[0]["payload_json"]), self._customer("1", "Acme"))
        self.assertEqual(pending[0]["attempts"], 0)
        self.assertIsNone(pending[0]["sent_at"])
        self.assertIsNone(pending[0]["last_error"])
        self.assertEqual(self.store.snapshot_stats()["pending_outbox"], 2)

        self.store.mark_outbox_sent([pending[0]["id"]])
        pending = self.store.pending_outbox()
        self.assertEqual([r["source_id"] for r in pending], ["2"])
        with self.store.connection() as conn:
            sent = conn.execute("SELECT * FROM outbox WHERE id=?", (1,)).fetchone()
            self.assertIsNotNone(sent["sent_at"])
            self.assertEqual(sent["attempts"], 1)
            self.assertIsNone(sent["last_error"])

        long_error = "push failed: " + ("x" * 3000)
        self.store.mark_outbox_failed([pending[0]["id"]], long_error)
        pending = self.store.pending_outbox()
        self.assertEqual([r["source_id"] for r in pending], ["2"])
        self.assertEqual(pending[0]["attempts"], 1)
        self.assertEqual(len(pending[0]["last_error"]), 2000)
        self.assertEqual(pending[0]["last_error"], long_error[:2000])
        self.assertIsNone(pending[0]["sent_at"])
        self.assertEqual(self.store.snapshot_stats()["pending_outbox"], 1)

        self.store.mark_outbox_sent([pending[0]["id"]])
        self.assertEqual(self.store.pending_outbox(), [])
        self.assertEqual(self.store.snapshot_stats()["pending_outbox"], 0)

        self.store.mark_outbox_sent([])
        self.store.mark_outbox_failed([], "ignored")
        self.assertEqual(self.store.pending_outbox(), [])

    def test_crm_records_are_local_and_replaceable(self) -> None:
        self.assertEqual(self.store.crm_records("expenses"), [])

        first = self.store.upsert_crm_record("expenses", "expense-1", {"amount": 100})
        self.assertEqual(first["id"], "expense-1")
        self.assertEqual(first["amount"], 100)
        self.assertTrue(first["updatedAt"])

        updated = self.store.upsert_crm_record("expenses", "expense-1", {"amount": 150})
        self.assertEqual(updated["amount"], 150)
        self.assertEqual(len(self.store.crm_records("expenses")), 1)
        self.assertEqual(self.store.crm_records("reminders"), [])

        self.assertTrue(self.store.delete_crm_record("expenses", "expense-1"))
        self.assertFalse(self.store.delete_crm_record("expenses", "expense-1"))
        self.assertEqual(self.store.crm_records("expenses"), [])


if __name__ == "__main__":
    unittest.main()
