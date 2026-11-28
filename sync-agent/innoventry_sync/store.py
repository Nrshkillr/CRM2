"""Local SQLite mirror and change-detection store.

The SQLite database is the CRM's local recovery cache.  It stores:

* one row per source entity with the last imported payload and hash,
* every snapshot that has been processed,
* a change log (new / updated / removed),
* a retry outbox for Supabase uploads,
* sync run history.

It never stores or copies the original Innoventry database.
"""
from __future__ import annotations

import hashlib
import json
import sqlite3
import uuid
from contextlib import contextmanager
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterable

SCHEMA = """
PRAGMA journal_mode=WAL;
PRAGMA foreign_keys=ON;

CREATE TABLE IF NOT EXISTS snapshots (
    id TEXT PRIMARY KEY,
    company TEXT NOT NULL,
    folder TEXT NOT NULL,
    archive_sha256 TEXT NOT NULL UNIQUE,
    dump_sha256 TEXT,
    source_path TEXT,
    mirrored_path TEXT,
    counts_json TEXT NOT NULL DEFAULT '{}',
    diagnostics_json TEXT NOT NULL DEFAULT '{}',
    warnings_json TEXT NOT NULL DEFAULT '[]',
    status TEXT NOT NULL DEFAULT 'imported',
    imported_at TEXT NOT NULL,
    pushed_at TEXT,
    remote_error TEXT
);

CREATE TABLE IF NOT EXISTS records (
    entity TEXT NOT NULL,
    source_id TEXT NOT NULL,
    source_hash TEXT NOT NULL,
    source_modified_at TEXT,
    data_json TEXT NOT NULL,
    first_seen_snapshot TEXT,
    last_seen_snapshot TEXT,
    is_deleted INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (entity, source_id)
);

CREATE TABLE IF NOT EXISTS changes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    snapshot_id TEXT NOT NULL,
    entity TEXT NOT NULL,
    source_id TEXT NOT NULL,
    change_type TEXT NOT NULL,
    old_hash TEXT,
    new_hash TEXT,
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS changes_snapshot_idx ON changes(snapshot_id);
CREATE INDEX IF NOT EXISTS changes_entity_idx ON changes(entity, change_type);

CREATE TABLE IF NOT EXISTS outbox (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    snapshot_id TEXT NOT NULL,
    entity TEXT NOT NULL,
    source_id TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    last_error TEXT,
    created_at TEXT NOT NULL,
    sent_at TEXT
);

CREATE INDEX IF NOT EXISTS outbox_pending_idx ON outbox(sent_at, id);

CREATE TABLE IF NOT EXISTS crm_records (
    entity TEXT NOT NULL,
    id TEXT NOT NULL,
    data_json TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (entity, id)
);

CREATE TABLE IF NOT EXISTS sync_runs (
    id TEXT PRIMARY KEY,
    snapshot_id TEXT,
    mode TEXT NOT NULL,
    started_at TEXT NOT NULL,
    finished_at TEXT,
    status TEXT NOT NULL,
    stats_json TEXT NOT NULL DEFAULT '{}',
    error TEXT
);
"""


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def canonical_json(value: Any) -> str:
    return json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False, default=str)


def record_hash(value: Any) -> str:
    return hashlib.sha256(canonical_json(value).encode("utf-8")).hexdigest()


@dataclass
class ApplyResult:
    counts: dict[str, int]
    changes: dict[str, int]
    new_snapshot: bool


class Store:
    def __init__(self, path: str | Path):
        self.path = Path(path)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        with self.connection() as conn:
            conn.executescript(SCHEMA)

    @contextmanager
    def connection(self):
        conn = sqlite3.connect(self.path, timeout=30)
        conn.row_factory = sqlite3.Row
        try:
            yield conn
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()

    def has_snapshot(self, archive_sha256: str) -> dict | None:
        with self.connection() as conn:
            row = conn.execute(
                "SELECT * FROM snapshots WHERE archive_sha256 = ?", (archive_sha256,)
            ).fetchone()
            return dict(row) if row else None

    def get_snapshot(self, snapshot_id: str) -> dict | None:
        with self.connection() as conn:
            row = conn.execute("SELECT * FROM snapshots WHERE id = ?", (snapshot_id,)).fetchone()
            return dict(row) if row else None

    def start_run(self, snapshot_id: str | None, mode: str) -> str:
        run_id = str(uuid.uuid4())
        with self.connection() as conn:
            conn.execute(
                "INSERT INTO sync_runs(id, snapshot_id, mode, started_at, status) VALUES (?,?,?,?,?)",
                (run_id, snapshot_id, mode, now_iso(), "running"),
            )
        return run_id

    def finish_run(self, run_id: str, status: str, stats: dict, error: str | None = None) -> None:
        with self.connection() as conn:
            conn.execute(
                "UPDATE sync_runs SET finished_at=?, status=?, stats_json=?, error=? WHERE id=?",
                (now_iso(), status, canonical_json(stats), error, run_id),
            )

    def apply_batch(
        self,
        *,
        snapshot: dict,
        entities: dict[str, list[dict[str, Any]]],
        deleted_entities: Iterable[str],
    ) -> ApplyResult:
        """Compare payloads with the last snapshot and update the local mirror.

        ``entities`` maps entity name -> list of records, each of which must
        contain ``source_id``.  Missing records for full-snapshot entities are
        marked deleted/cancelled, not physically removed.
        """
        counts: dict[str, int] = {}
        change_counts: dict[str, int] = {"new": 0, "updated": 0, "unchanged": 0, "removed": 0}
        seen_at = snapshot["imported_at"]
        with self.connection() as conn:
            existing_snapshot = conn.execute(
                "SELECT id FROM snapshots WHERE id=?", (snapshot["id"],)
            ).fetchone()
            if existing_snapshot:
                return ApplyResult(counts={}, changes=change_counts, new_snapshot=False)

            for entity, rows in entities.items():
                counts[entity] = len(rows)
                current_ids: set[str] = set()
                for row in rows:
                    source_id = str(row["source_id"])
                    current_ids.add(source_id)
                    payload = canonical_json(row)
                    digest = record_hash(row)
                    old = conn.execute(
                        "SELECT source_hash, is_deleted FROM records WHERE entity=? AND source_id=?",
                        (entity, source_id),
                    ).fetchone()
                    if old is None:
                        change = "new"
                        change_counts["new"] += 1
                        conn.execute(
                            "INSERT INTO records(entity, source_id, source_hash, source_modified_at, data_json,"
                            " first_seen_snapshot, last_seen_snapshot, is_deleted, updated_at)"
                            " VALUES (?,?,?,?,?,?,?,0,?)",
                            (
                                entity,
                                source_id,
                                digest,
                                row.get("source_modified_at"),
                                payload,
                                snapshot["id"],
                                snapshot["id"],
                                seen_at,
                            ),
                        )
                    elif old["source_hash"] != digest or old["is_deleted"]:
                        change = "updated"
                        change_counts["updated"] += 1
                        conn.execute(
                            "UPDATE records SET source_hash=?, source_modified_at=?, data_json=?,"
                            " last_seen_snapshot=?, is_deleted=0, updated_at=?"
                            " WHERE entity=? AND source_id=?",
                            (
                                digest,
                                row.get("source_modified_at"),
                                payload,
                                snapshot["id"],
                                seen_at,
                                entity,
                                source_id,
                            ),
                        )
                    else:
                        change = "unchanged"
                        change_counts["unchanged"] += 1
                        conn.execute(
                            "UPDATE records SET last_seen_snapshot=?, updated_at=? WHERE entity=? AND source_id=?",
                            (snapshot["id"], seen_at, entity, source_id),
                        )
                    if change in {"new", "updated"}:
                        conn.execute(
                            "INSERT INTO changes(snapshot_id, entity, source_id, change_type, old_hash, new_hash, created_at)"
                            " VALUES (?,?,?,?,?,?,?)",
                            (
                                snapshot["id"],
                                entity,
                                source_id,
                                change,
                                old["source_hash"] if old else None,
                                digest,
                                seen_at,
                            ),
                        )
                        conn.execute(
                            "INSERT INTO outbox(snapshot_id, entity, source_id, payload_json, created_at)"
                            " VALUES (?,?,?,?,?)",
                            (snapshot["id"], entity, source_id, payload, seen_at),
                        )

                if entity in deleted_entities:
                    missing = conn.execute(
                        "SELECT source_id FROM records WHERE entity=? AND is_deleted=0"
                        " AND last_seen_snapshot<>?",
                        (entity, snapshot["id"]),
                    ).fetchall()
                    for row in missing:
                        sid = row["source_id"]
                        if sid in current_ids:
                            continue
                        conn.execute(
                            "UPDATE records SET is_deleted=1, updated_at=? WHERE entity=? AND source_id=?",
                            (seen_at, entity, sid),
                        )
                        conn.execute(
                            "INSERT INTO changes(snapshot_id, entity, source_id, change_type, created_at)"
                            " VALUES (?,?,?,'removed',?)",
                            (snapshot["id"], entity, sid, seen_at),
                        )
                        change_counts["removed"] += 1

            conn.execute(
                "INSERT INTO snapshots(id, company, folder, archive_sha256, dump_sha256, source_path,"
                " mirrored_path, counts_json, diagnostics_json, warnings_json, status, imported_at)"
                " VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
                (
                    snapshot["id"],
                    snapshot["company"],
                    snapshot["folder"],
                    snapshot["archive_sha256"],
                    snapshot.get("dump_sha256"),
                    snapshot.get("source_path"),
                    snapshot.get("mirrored_path"),
                    canonical_json(snapshot.get("counts", {})),
                    canonical_json(snapshot.get("diagnostics", {})),
                    canonical_json(snapshot.get("warnings", [])),
                    "imported",
                    seen_at,
                ),
            )
        return ApplyResult(counts=counts, changes=change_counts, new_snapshot=True)

    def pending_outbox(self, limit: int = 1000) -> list[dict]:
        with self.connection() as conn:
            rows = conn.execute(
                "SELECT * FROM outbox WHERE sent_at IS NULL ORDER BY id LIMIT ?", (limit,)
            ).fetchall()
            return [dict(r) for r in rows]

    def mark_outbox_sent(self, ids: list[int]) -> None:
        if not ids:
            return
        marks = ",".join("?" for _ in ids)
        with self.connection() as conn:
            conn.execute(
                f"UPDATE outbox SET sent_at=?, attempts=attempts+1 WHERE id IN ({marks})",
                (now_iso(), *ids),
            )

    def mark_outbox_failed(self, ids: list[int], error: str) -> None:
        if not ids:
            return
        marks = ",".join("?" for _ in ids)
        with self.connection() as conn:
            conn.execute(
                f"UPDATE outbox SET attempts=attempts+1, last_error=? WHERE id IN ({marks})",
                (error[:2000], *ids),
            )

    def mark_snapshot_pushed(self, snapshot_id: str) -> None:
        with self.connection() as conn:
            conn.execute(
                "UPDATE snapshots SET status='pushed', pushed_at=?, remote_error=NULL WHERE id=?",
                (now_iso(), snapshot_id),
            )

    def mark_snapshot_push_failed(self, snapshot_id: str, error: str) -> None:
        with self.connection() as conn:
            conn.execute(
                "UPDATE snapshots SET status='push_failed', remote_error=? WHERE id=?",
                (error[:2000], snapshot_id),
            )

    def records_for_entity(self, entity: str, *, include_deleted: bool = False) -> list[dict]:
        with self.connection() as conn:
            clause = "" if include_deleted else " AND is_deleted=0"
            rows = conn.execute(
                f"SELECT data_json FROM records WHERE entity=?{clause} ORDER BY source_id", (entity,)
            ).fetchall()
            return [json.loads(row["data_json"]) for row in rows]

    def crm_records(self, entity: str) -> list[dict]:
        with self.connection() as conn:
            rows = conn.execute(
                "SELECT data_json FROM crm_records WHERE entity=? ORDER BY updated_at DESC, id", (entity,)
            ).fetchall()
            return [json.loads(row["data_json"]) for row in rows]

    def upsert_crm_record(self, entity: str, record_id: str, values: dict) -> dict:
        record = {"id": str(record_id), **values, "updatedAt": now_iso()}
        with self.connection() as conn:
            conn.execute(
                "INSERT INTO crm_records(entity, id, data_json, updated_at) VALUES (?,?,?,?)"
                " ON CONFLICT(entity, id) DO UPDATE SET data_json=excluded.data_json, updated_at=excluded.updated_at",
                (entity, str(record_id), canonical_json(record), record["updatedAt"]),
            )
        return record

    def delete_crm_record(self, entity: str, record_id: str) -> bool:
        with self.connection() as conn:
            cursor = conn.execute("DELETE FROM crm_records WHERE entity=? AND id=?", (entity, str(record_id)))
            return cursor.rowcount > 0

    def snapshot_stats(self) -> dict:
        with self.connection() as conn:
            return {
                "snapshots": conn.execute("SELECT COUNT(*) c FROM snapshots").fetchone()["c"],
                "records": conn.execute("SELECT COUNT(*) c FROM records").fetchone()["c"],
                "pending_outbox": conn.execute(
                    "SELECT COUNT(*) c FROM outbox WHERE sent_at IS NULL"
                ).fetchone()["c"],
                "last_snapshot": dict(
                    conn.execute(
                        "SELECT * FROM snapshots ORDER BY imported_at DESC LIMIT 1"
                    ).fetchone()
                    or {}
                ),
            }
