"""Tests for the loopback-only CRM connector service."""
from __future__ import annotations

import json
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from dataclasses import replace
from http.server import ThreadingHTTPServer
from pathlib import Path

from innoventry_sync.config import ServerConfig, load_config
from innoventry_sync.local_server import AgentHandler, AgentState, build_dataset, serve
from innoventry_sync.store import Store


class LocalServerTests(unittest.TestCase):
    def setUp(self) -> None:
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        root = Path(tmp.name)
        self.root = root
        base = load_config()
        self.config = replace(
            base,
            repo_root=root,
            company="Test Company",
            backup_root=root / "backups",
            mirror_root=root / "mirror",
            work_root=root / "work",
            db_path=root / "storage" / "agent.db",
            log_path=root / "logs" / "sync.log",
            organization_id="org-1",
            server=ServerConfig(token="test-token"),
        )
        (self.config.backup_root / "Test Company" / "2026-01-01").mkdir(parents=True)
        (self.config.backup_root / "Test Company" / "2026-01-01" / "backup.sql.zip").write_bytes(b"x" * 2048)
        (self.config.backup_root / "Second Company" / "2026-01-02").mkdir(parents=True)
        (self.config.backup_root / "Second Company" / "2026-01-02" / "backup.sql.zip").write_bytes(b"x" * 2048)
        self.store = Store(self.config.db_path)
        self.server = ThreadingHTTPServer(("127.0.0.1", 0), AgentHandler)
        self.server.agent = AgentState(self.config, self.store, "test-token", threading.Lock())  # type: ignore[attr-defined]
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        # Cleanups run in reverse order: stop the loop, close the socket, join.
        self.addCleanup(self.thread.join, 2)
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.server.shutdown)
        self.base_url = f"http://127.0.0.1:{self.server.server_port}"

    def request(self, path: str, *, token: str = "test-token", body: dict | None = None, method: str = "GET") -> tuple[int, dict]:
        data = json.dumps(body).encode("utf-8") if body is not None else None
        request = urllib.request.Request(
            f"{self.base_url}{path}",
            data=data,
            method=method,
            headers={"Authorization": f"Bearer {token}"},
        )
        try:
            with urllib.request.urlopen(request, timeout=5) as response:
                return response.status, json.loads(response.read().decode("utf-8"))
        except urllib.error.HTTPError as error:
            return error.code, json.loads(error.read().decode("utf-8"))

    def test_health_requires_bearer_token(self) -> None:
        status, payload = self.request("/health", token="wrong-token")
        self.assertEqual(status, 401)
        self.assertEqual(payload, {"error": "unauthorized"})

    def test_health_reports_read_only_source(self) -> None:
        status, payload = self.request("/health")
        self.assertEqual(status, 200)
        self.assertEqual(payload["status"], "ok")
        self.assertTrue(payload["readOnlySource"])
        self.assertEqual(payload["company"], "Test Company")

    def test_crm_records_can_be_created_updated_and_deleted(self) -> None:
        status, created = self.request(
            "/crm",
            method="POST",
            body={"entity": "expenses", "action": "create", "values": {"amount": 100}},
        )
        self.assertEqual(status, 200)
        record_id = created["record"]["id"]

        status, updated = self.request(
            "/crm",
            method="POST",
            body={"entity": "expenses", "action": "update", "id": record_id, "values": {"amount": 125}},
        )
        self.assertEqual(status, 200)
        self.assertEqual(updated["record"]["amount"], 125)

        status, dataset = self.request("/dataset")
        self.assertEqual(status, 200)
        self.assertEqual(dataset["crm"]["expenses"][0]["amount"], 125)

        status, deleted = self.request(
            "/crm",
            method="POST",
            body={"entity": "expenses", "action": "delete", "id": record_id},
        )
        self.assertEqual(status, 200)
        self.assertTrue(deleted["deleted"])

    def test_dataset_parses_snapshot_json_fields(self) -> None:
        self.store.apply_batch(
            snapshot={
                "id": "snap-1",
                "company": "Test Company",
                "folder": "backup-1",
                "archive_sha256": "sha-1",
                "dump_sha256": "dump-1",
                "source_path": "source.zip",
                "mirrored_path": "mirror.zip",
                "counts": {"customers": 2},
                "diagnostics": {"totals": {"sales": 10}},
                "warnings": ["needs review"],
                "imported_at": "2026-01-01T00:00:00+00:00",
            },
            entities={"customers": [{"source_id": "1", "name": "Acme"}]},
            deleted_entities=set(),
        )
        dataset = build_dataset(self.config, self.store)
        snapshot = dataset["snapshots"][0]
        self.assertEqual(snapshot["counts"], {"customers": 2})
        self.assertEqual(snapshot["diagnostics"], {"totals": {"sales": 10}})
        self.assertEqual(snapshot["warnings"], ["needs review"])
        self.assertNotIn("warnings_json", snapshot)

    def test_source_lists_companies_and_switches_database(self) -> None:
        status, source = self.request("/source")
        self.assertEqual(status, 200)
        self.assertEqual(source["company"], "Test Company")
        self.assertEqual(
            sorted(item["name"] for item in source["companies"]),
            ["Second Company", "Test Company"],
        )

        status, switched = self.request(
            "/source", method="POST", body={"company": "Second Company"}
        )
        self.assertEqual(status, 200)
        self.assertEqual(switched["company"], "Second Company")
        self.assertTrue(switched["databasePath"].replace("\\", "/").endswith(
            "storage/sources/Second_Company/agent.db"
        ))
        self.assertTrue((self.root / "storage" / "active-source.json").is_file())

        status, health = self.request("/health")
        self.assertEqual(status, 200)
        self.assertEqual(health["company"], "Second Company")

        status, restored = self.request("/source", method="POST", body={"company": "Test Company"})
        self.assertEqual(status, 200)
        self.assertEqual(restored["databasePath"], str(self.root / "storage" / "agent.db"))

    def test_token_can_be_rotated(self) -> None:
        self.server.agent.config = replace(  # type: ignore[attr-defined]
            self.config,
            server=ServerConfig(token="", token_file=str(self.root / "agent.token")),
        )
        status, payload = self.request("/token/rotate", method="POST", body={})
        self.assertEqual(status, 200)
        token = payload["token"]
        self.assertTrue(token)
        self.assertEqual((self.root / "agent.token").read_text(encoding="utf-8").strip(), token)

        status, _ = self.request("/health", token=token)
        self.assertEqual(status, 200)
        status, _ = self.request("/health", token="test-token")
        self.assertEqual(status, 401)

    def test_source_rejects_unknown_company(self) -> None:
        status, payload = self.request("/source", method="POST", body={"company": "Missing"})
        self.assertEqual(status, 400)
        self.assertIn("not found", payload["error"])

    def test_serve_refuses_non_loopback_host(self) -> None:
        with self.assertRaises(RuntimeError):
            serve(self.config, host="0.0.0.0", port=0)


if __name__ == "__main__":
    unittest.main()
