"""Active source selection for the loopback CRM connector.

A source is a company in an Innoventry backup root. Each company gets its own
SQLite database, so switching companies can never mix records that share the
same source IDs. The selection is stored outside the web root and is read by
both the CLI and the agent service.
"""
from __future__ import annotations

import json
import os
import re
import time
from dataclasses import asdict, replace
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from .config import AgentConfig

ACTIVE_SOURCE_FILE = "storage/active-source.json"


def active_source_path(repo_root: Path) -> Path:
    return Path(repo_root) / ACTIVE_SOURCE_FILE


def read_active_source(repo_root: Path) -> dict[str, Any] | None:
    path = active_source_path(repo_root)
    if not path.is_file():
        return None
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return None
    return data if isinstance(data, dict) else None


def company_slug(company: str) -> str:
    slug = re.sub(r"[^A-Za-z0-9._-]+", "_", company).strip("._")
    return slug or "company"


def source_db_path(repo_root: Path, company: str) -> Path:
    return Path(repo_root) / "storage" / "sources" / company_slug(company) / "agent.db"


def _resolve(repo_root: Path, value: str | Path) -> Path:
    path = Path(value)
    return path if path.is_absolute() else repo_root / path


def apply_active_source(config: AgentConfig, source: dict[str, Any] | None) -> AgentConfig:
    """Apply a saved source without overriding explicit environment variables."""
    if not source:
        return config
    company = str(source.get("company") or config.company).strip() or config.company
    backup_root = (
        _resolve(config.repo_root, str(source["backupRoot"]))
        if source.get("backupRoot")
        else config.backup_root
    )
    db_path = (
        _resolve(config.repo_root, str(source["dbPath"]))
        if source.get("dbPath")
        else config.db_path
    )
    return replace(config, company=company, backup_root=backup_root, db_path=db_path)


def write_active_source(
    config: AgentConfig,
    *,
    company: str,
    backup_root: str | Path | None = None,
    db_path: str | Path | None = None,
) -> dict[str, Any]:
    """Validate and persist the selected company/backup location.

    Only files under the CRM ``storage`` directory are written. The backup
    root is checked for read access and is never modified.
    """
    name = company.strip()
    if not name:
        raise ValueError("company is required")
    root = Path(backup_root) if backup_root else config.backup_root
    if not root.is_absolute():
        root = config.repo_root / root
    company_dir = root / name
    if not company_dir.is_dir():
        raise ValueError(f"company backup folder not found (read access required): {company_dir}")

    existing = read_active_source(config.repo_root) or {}
    raw_databases = existing.get("databases")
    databases = (
        {str(key): str(value) for key, value in raw_databases.items()}
        if isinstance(raw_databases, dict)
        else {}
    )
    current = str(existing.get("company") or config.company)
    if current and current not in databases:
        databases[current] = str(existing.get("dbPath") or config.db_path)

    storage_root = (config.repo_root / "storage").resolve()
    if db_path is None:
        mapped = databases.get(name)
        target_db = _resolve(config.repo_root, mapped) if mapped else source_db_path(config.repo_root, name)
        if storage_root not in target_db.resolve().parents:
            raise ValueError("the CRM database must stay inside storage/")
        databases[name] = str(target_db)
    else:
        target_db = _resolve(config.repo_root, db_path)
        if storage_root not in target_db.resolve().parents:
            raise ValueError("the CRM database must stay inside storage/")
        databases[name] = str(target_db)

    source = {
        "company": name,
        "backupRoot": str(root),
        "dbPath": str(target_db),
        "databases": databases,
        "updatedAt": datetime.now(timezone.utc).isoformat(),
    }
    path = active_source_path(config.repo_root)
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(source, indent=2) + "\n", encoding="utf-8")
    os.replace(tmp, path)
    return source


def source_summary(config: AgentConfig, store: Any) -> dict[str, Any]:
    """Describe the source currently feeding the web app."""
    latest: dict[str, Any] | None = None
    try:
        with store.connection() as conn:
            row = conn.execute(
                "SELECT id, archive_sha256, mirrored_path, imported_at FROM snapshots ORDER BY imported_at DESC LIMIT 1"
            ).fetchone()
        if row:
            latest = dict(row)
    except Exception:  # pragma: no cover - defensive for a fresh database
        latest = None
    return {
        "company": config.company,
        "backupRoot": str(config.backup_root),
        "companyFolder": str(config.company_dir),
        "databasePath": str(config.db_path),
        "mirrorFolder": str(config.mirror_company_dir),
        "organizationId": config.organization_id,
        "latestSnapshot": latest,
        "activeSourcePath": str(active_source_path(config.repo_root)),
        "updatedAt": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
    }


def as_source_dict(source: dict[str, Any]) -> dict[str, Any]:
    return dict(asdict(source)) if hasattr(source, "__dataclass_fields__") else dict(source)
