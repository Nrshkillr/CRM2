"""Loopback-only JSON service that lets the CRM read the local Innoventry mirror.

The service is intentionally narrow:

* it binds to 127.0.0.1 only;
* every request requires a bearer token held by the CRM server;
* source backup folders are never opened for writing;
* only the local SQLite mirror and CRM-owned local records can be changed.
"""
from __future__ import annotations

import hmac
import json
import logging
import secrets
import tempfile
import threading
import uuid
import zipfile
from dataclasses import asdict, dataclass
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

from .backup import BackupError, discover_backups, discover_companies
from .config import AgentConfig
from .h2dump import DumpError, load_dump
from .pipeline import SyncPipeline
from .source import apply_active_source, source_summary, write_active_source
from .store import Store

log = logging.getLogger(__name__)

MAX_BODY_BYTES = 12 * 1024 * 1024
CRM_ENTITIES = {"dispatches", "reminders", "follow_ups", "expenses", "notifications"}


@dataclass
class AgentState:
    """Mutable server state so Settings can switch sources and rotate tokens."""

    config: AgentConfig
    store: Store
    token: str
    lock: threading.Lock


def _date(value: Any) -> str:
    text = str(value or "").strip()
    return text[:10]


def resolve_token(config: AgentConfig) -> str:
    """Return the local bearer token, creating a private token file once."""
    configured = config.server.token.strip()
    if configured:
        return configured
    token_file = Path(config.server.token_file)
    if token_file.exists():
        existing = token_file.read_text(encoding="utf-8").strip()
        if existing:
            return existing
    token = secrets.token_urlsafe(36)
    token_file.parent.mkdir(parents=True, exist_ok=True)
    token_file.write_text(token + "\n", encoding="utf-8")
    try:
        token_file.chmod(0o600)
    except OSError:
        # Windows ignores POSIX permissions; the file remains local-only.
        pass
    print(f"Generated CRM agent token at {token_file}")
    return token


def rotate_token(config: AgentConfig) -> str:
    """Generate a new token in the token file and return it."""
    if config.server.token.strip():
        raise ValueError(
            "The agent token is set in configuration. Remove CRM_AGENT_TOKEN and [server].token first."
        )
    token_file = Path(config.server.token_file)
    token = secrets.token_urlsafe(36)
    token_file.parent.mkdir(parents=True, exist_ok=True)
    token_file.write_text(token + "\n", encoding="utf-8")
    try:
        token_file.chmod(0o600)
    except OSError:
        pass
    print(f"Rotated CRM agent token at {token_file}")
    return token


def _company_from_row(row: dict[str, Any]) -> dict[str, Any]:
    return {
        "name": str(row.get("NAME") or ""),
        "guid": str(row.get("GUID") or ""),
        "company_code": str(row.get("COMPANYID") or ""),
        "address": " ".join(
            str(row.get(key) or "").strip()
            for key in ("ADDRESS1", "ADDRESS2", "ADDRESS3")
            if row.get(key)
        ),
        "city": str(row.get("ADDRESS3") or ""),
        "state": str(row.get("STATE") or ""),
        "pincode": str(row.get("PIN") or ""),
        "phone": str(row.get("PHONE") or ""),
        "mobile": str(row.get("MOBILE") or ""),
        "email": str(row.get("EMAIL") or ""),
        "gstin": str(row.get("PAN") or ""),
        "books_from": _date(row.get("BOOKSFROM")),
    }


def _company_from_mirror(mirrored_path: str) -> dict[str, Any] | None:
    path = Path(mirrored_path)
    if not path.exists():
        return None
    try:
        with tempfile.TemporaryDirectory(prefix="tradebook-company-") as temp_dir:
            if path.suffix.lower() == ".zip":
                with zipfile.ZipFile(path, "r") as archive:
                    names = [n for n in archive.namelist() if n.lower().endswith(".sql")]
                    if not names:
                        return None
                    sql_path = Path(temp_dir) / "backup.h2.sql"
                    with archive.open(names[0], "r") as source, open(sql_path, "wb") as target:
                        while chunk := source.read(1024 * 1024):
                            target.write(chunk)
            else:
                sql_path = path
            dump = load_dump(sql_path, tables=["BA_COMPANY"])
            rows = dump.table("BA_COMPANY")
            return _company_from_row(rows[0]) if rows else None
    except (OSError, zipfile.BadZipFile, DumpError) as exc:
        log.warning("could not read company profile from mirror: %s", exc)
        return None


def company_profile(config: AgentConfig, store: Store) -> dict[str, Any]:
    records = store.records_for_entity("company")
    if records:
        row = records[0]
        return {
            "name": str(row.get("name") or config.company),
            "address": str(row.get("address") or ""),
            "city": str(row.get("city") or ""),
            "state": str(row.get("state") or ""),
            "pincode": str(row.get("pincode") or ""),
            "phone": str(row.get("phone") or row.get("mobile") or ""),
            "email": str(row.get("email") or ""),
            "gstin": str(row.get("gstin") or ""),
            "books_from": _date(row.get("books_from")),
        }

    with store.connection() as conn:
        row = conn.execute(
            "SELECT diagnostics_json, mirrored_path FROM snapshots ORDER BY imported_at DESC LIMIT 1"
        ).fetchone()
    if row:
        try:
            diagnostics = json.loads(row["diagnostics_json"] or "{}")
        except json.JSONDecodeError:
            diagnostics = {}
        source = diagnostics.get("company")
        if isinstance(source, dict) and source:
            return {
                "name": str(source.get("name") or config.company),
                "address": str(source.get("address") or ""),
                "city": str(source.get("city") or ""),
                "state": str(source.get("state") or ""),
                "pincode": str(source.get("pincode") or ""),
                "phone": str(source.get("phone") or source.get("mobile") or ""),
                "email": str(source.get("email") or ""),
                "gstin": str(source.get("gstin") or ""),
                "books_from": _date(source.get("books_from")),
            }
        mirrored = _company_from_mirror(row["mirrored_path"] or "")
        if mirrored:
            return mirrored

    return {
        "name": config.company,
        "address": "",
        "city": "",
        "state": "",
        "pincode": "",
        "phone": "",
        "email": "",
        "gstin": "",
        "books_from": "",
    }


def build_dataset(config: AgentConfig, store: Store) -> dict[str, Any]:
    entities = {
        "customers": store.records_for_entity("customers"),
        "suppliers": store.records_for_entity("suppliers"),
        "products": store.records_for_entity("products"),
        "sales_invoices": store.records_for_entity("sales_invoices"),
        "customer_payments": store.records_for_entity("customer_payments"),
        "purchase_invoices": store.records_for_entity("purchase_invoices"),
        "supplier_payments": store.records_for_entity("supplier_payments"),
        "returns": store.records_for_entity("returns"),
    }
    with store.connection() as conn:
        snapshots = []
        for row in conn.execute("SELECT * FROM snapshots ORDER BY imported_at DESC"):
            item = dict(row)
            for key, default in (("counts_json", {}), ("diagnostics_json", {}), ("warnings_json", [])):
                target = key.removesuffix("_json")
                raw = item.pop(key, None)
                try:
                    item[target] = json.loads(raw) if raw else default
                except json.JSONDecodeError:
                    item[target] = default
            snapshots.append(item)
        sync_runs = []
        for row in conn.execute("SELECT * FROM sync_runs ORDER BY started_at DESC LIMIT 100"):
            item = dict(row)
            try:
                item["stats"] = json.loads(item.pop("stats_json") or "{}")
            except json.JSONDecodeError:
                item["stats"] = {}
            sync_runs.append(item)

    crm = {entity: store.crm_records(entity) for entity in sorted(CRM_ENTITIES)}
    return {
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "organizationId": config.organization_id,
        "sourceSystem": config.source_system,
        "company": company_profile(config, store),
        "entities": entities,
        "snapshots": snapshots,
        "syncRuns": sync_runs,
        "crm": crm,
    }


class AgentHandler(BaseHTTPRequestHandler):
    server_version = "TradebookAgent/1.0"

    @property
    def agent(self) -> AgentState:
        return self.server.agent  # type: ignore[attr-defined]

    def log_message(self, format: str, *args: Any) -> None:
        log.info("%s - %s", self.address_string(), format % args)

    def _authorized(self) -> bool:
        header = self.headers.get("Authorization", "")
        expected = f"Bearer {self.agent.token}"
        return hmac.compare_digest(header, expected)

    def _send_json(self, status: int, payload: Any) -> None:
        body = json.dumps(payload, default=str).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(body)

    def _read_json(self) -> dict[str, Any]:
        raw_length = self.headers.get("Content-Length", "0")
        try:
            length = int(raw_length)
        except ValueError as exc:
            raise ValueError("invalid Content-Length") from exc
        if length <= 0:
            return {}
        if length > MAX_BODY_BYTES:
            raise ValueError("request body too large")
        raw = self.rfile.read(length)
        value = json.loads(raw.decode("utf-8"))
        if not isinstance(value, dict):
            raise ValueError("request body must be a JSON object")
        return value

    def _routes_get(self, path: str) -> Any:
        state = self.agent
        config, store = state.config, state.store
        if path == "/source":
            return {
                **source_summary(config, store),
                "companies": [item.to_dict() for item in discover_companies(config)],
            }
        if path == "/health":
            return {
                "status": "ok",
                "service": "tradebook-innoventry-agent",
                "version": "1.0.0",
                "readOnlySource": True,
                "sourceSystem": config.source_system,
                "company": config.company,
                "organizationId": config.organization_id,
                "time": datetime.now(timezone.utc).isoformat(),
            }
        if path == "/status":
            return {
                "status": "ok",
                "company": config.company,
                "organizationId": config.organization_id,
                "sourceSystem": config.source_system,
                "sourceRoot": str(config.backup_root),
                "readOnlySource": True,
                "stats": store.snapshot_stats(),
                "time": datetime.now(timezone.utc).isoformat(),
            }
        if path == "/dataset":
            return build_dataset(config, store)
        if path == "/crm":
            return {entity: store.crm_records(entity) for entity in sorted(CRM_ENTITIES)}
        if path == "/discover":
            candidates = discover_backups(config, config.company)
            return {"company": config.company, "candidates": [asdict(item) for item in candidates]}
        return None

    def _routes_post(self, path: str, body: dict[str, Any]) -> Any:
        state = self.agent
        config, store, lock = state.config, state.store, state.lock
        if path == "/token/rotate":
            with lock:
                token = rotate_token(config)
                state.token = token
            return {"ok": True, "token": token}
        if path == "/source":
            with lock:
                backup_root = body.get("backupRoot")
                source = write_active_source(
                    state.config,
                    company=str(body.get("company") or ""),
                    backup_root=Path(str(backup_root)) if backup_root else None,
                )
                new_config = apply_active_source(state.config, source)
                new_config.ensure_directories()
                state.config = new_config
                state.store = Store(new_config.db_path)
                return {
                    **source_summary(state.config, state.store),
                    "companies": [item.to_dict() for item in discover_companies(state.config)],
                }
        if path == "/sync":
            with lock:
                pipeline = SyncPipeline(config, store)
                try:
                    result = pipeline.sync(
                        company=body.get("company") or None,
                        folder=body.get("folder") or None,
                        dry_run=bool(body.get("dryRun")),
                        force=bool(body.get("force")),
                        skip_wait=bool(body.get("skipWait")),
                    )
                finally:
                    pipeline.close()
                return asdict(result)
        if path == "/retry":
            with lock:
                pipeline = SyncPipeline(config, store)
                try:
                    return pipeline.retry_pending()
                finally:
                    pipeline.close()
        if path == "/crm":
            entity = str(body.get("entity") or "")
            action = str(body.get("action") or "")
            if entity not in CRM_ENTITIES:
                raise ValueError(f"unsupported CRM entity: {entity}")
            if action == "delete":
                record_id = str(body.get("id") or "")
                if not record_id:
                    raise ValueError("id is required")
                deleted = store.delete_crm_record(entity, record_id)
                return {"ok": True, "deleted": deleted}
            values = body.get("values")
            if not isinstance(values, dict):
                raise ValueError("values must be an object")
            record_id = str(body.get("id") or values.get("id") or uuid.uuid4())
            if action == "update":
                existing = next((r for r in store.crm_records(entity) if r.get("id") == record_id), {})
                merged = {key: value for key, value in existing.items() if key not in {"id", "updatedAt"}}
                merged.update(values)
                values = merged
            elif action != "create":
                raise ValueError("unsupported CRM action")
            return {"ok": True, "record": store.upsert_crm_record(entity, record_id, values)}
        return None

    def _dispatch(self, method: str) -> None:
        if not self._authorized():
            self._send_json(401, {"error": "unauthorized"})
            return
        path = urlparse(self.path).path.rstrip("/") or "/"
        try:
            if method == "GET":
                result = self._routes_get(path)
            else:
                result = self._routes_post(path, self._read_json())
            if result is None:
                self._send_json(404, {"error": "not found"})
                return
            self._send_json(200, result)
        except (ValueError, BackupError, DumpError) as exc:
            self._send_json(400, {"error": str(exc)})
        except Exception as exc:  # pragma: no cover - defensive server boundary
            log.exception("agent request failed")
            self._send_json(500, {"error": str(exc)})

    def do_GET(self) -> None:  # noqa: N802 - BaseHTTPRequestHandler API
        self._dispatch("GET")

    def do_POST(self) -> None:  # noqa: N802 - BaseHTTPRequestHandler API
        self._dispatch("POST")


def serve(config: AgentConfig, *, host: str | None = None, port: int | None = None) -> None:
    server_config = config.server
    bind_host = host or server_config.host
    bind_port = port or server_config.port
    if bind_host.lower() not in {"127.0.0.1", "localhost", "::1"}:
        raise RuntimeError("the CRM agent may only bind to a loopback address")

    config.ensure_directories()
    token = resolve_token(config)
    store = Store(config.db_path)
    server = ThreadingHTTPServer((bind_host, bind_port), AgentHandler)
    server.agent = AgentState(config, store, token, threading.Lock())  # type: ignore[attr-defined]
    print(f"Tradebook agent listening on http://{bind_host}:{bind_port}")
    print("Use the token printed above in CRM Settings. Source backups are never written to.")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
