"""Configuration for the Innoventry -> CRM sync agent.

All paths are resolved relative to the repository root (the parent of the
``sync-agent`` directory) unless they are absolute.  Secrets can be supplied
through environment variables so they never have to live in a tracked file.
"""
from __future__ import annotations

import json
import os
import re
import tomllib
from dataclasses import dataclass, field
from pathlib import Path


def _bool(value: str | None, default: bool = False) -> bool:
    if value is None:
        return default
    return value.strip().lower() in {"1", "true", "yes", "on"}


@dataclass
class SupabaseConfig:
    url: str = ""
    service_role_key: str = ""
    org_id: str = ""
    enabled: bool = True
    batch_size: int = 400
    timeout_seconds: int = 60

    @property
    def configured(self) -> bool:
        return bool(self.url and self.service_role_key and self.org_id)


@dataclass
class ServerConfig:
    host: str = "127.0.0.1"
    port: int = 8787
    token: str = ""
    token_file: str = "storage/agent.token"

    @property
    def is_loopback(self) -> bool:
        return self.host.lower() in {"127.0.0.1", "localhost", "::1"}


@dataclass
class AgentConfig:
    repo_root: Path
    backup_root: Path
    company: str
    mirror_root: Path
    work_root: Path
    db_path: Path
    log_path: Path
    stability_seconds: int = 45
    minimum_age_seconds: int = 30
    require_zip_test: bool = True
    keep_extracted_sql: bool = False
    poll_seconds: int = 30
    supabase: SupabaseConfig = field(default_factory=SupabaseConfig)
    server: ServerConfig = field(default_factory=ServerConfig)
    organization_id: str = ""
    source_system: str = "innoventry"

    @property
    def company_dir(self) -> Path:
        return self.backup_root / self.company

    @property
    def company_slug(self) -> str:
        slug = re.sub(r"[^A-Za-z0-9._-]+", "_", self.company).strip("._")
        return slug or "company"

    @property
    def mirror_company_dir(self) -> Path:
        return self.mirror_root / self.company_slug

    def ensure_directories(self) -> None:
        token_parent = Path(self.server.token_file).parent
        for path in (self.mirror_root, self.work_root, self.db_path.parent, self.log_path.parent, token_parent):
            path.mkdir(parents=True, exist_ok=True)


def load_config(config_path: str | Path | None = None) -> AgentConfig:
    repo_root = Path(__file__).resolve().parents[2]
    path = Path(config_path) if config_path else repo_root / "sync-agent" / "config" / "agent.toml"
    raw: dict = {}
    if path.exists():
        with open(path, "rb") as fh:
            raw = tomllib.load(fh)

    agent = raw.get("agent", {})
    supabase = raw.get("supabase", {})
    server_raw = raw.get("server", {})

    backup_root = Path(
        os.environ.get("INNOVENTRY_BACKUP_ROOT")
        or agent.get("backup_root")
        or r"C:\Innoventry\backup"
    )
    company = os.environ.get("INNOVENTRY_COMPANY") or agent.get("company") or "LIBERTY ENTERPRISES GST"
    mirror_root = Path(os.environ.get("CRM_MIRROR_ROOT") or agent.get("mirror_root") or "storage/mirror")
    work_root = Path(os.environ.get("CRM_WORK_ROOT") or agent.get("work_root") or "storage/work")
    db_path = Path(os.environ.get("CRM_DB_PATH") or agent.get("db_path") or "storage/agent.db")
    log_path = Path(os.environ.get("CRM_LOG_PATH") or agent.get("log_path") or "storage/logs/sync.log")

    # A source chosen in Settings or with `innoventry_sync use` is the default,
    # but explicit environment variables still win for advanced setups.
    active_path = repo_root / "storage" / "active-source.json"
    if active_path.is_file():
        try:
            active = json.loads(active_path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            active = {}
        if isinstance(active, dict):
            if not os.environ.get("INNOVENTRY_COMPANY") and active.get("company"):
                company = str(active["company"])
            if not os.environ.get("INNOVENTRY_BACKUP_ROOT") and active.get("backupRoot"):
                backup_root = Path(str(active["backupRoot"]))
            if not os.environ.get("CRM_DB_PATH") and active.get("dbPath"):
                db_path = Path(str(active["dbPath"]))

    if not backup_root.is_absolute():
        backup_root = repo_root / backup_root
    if not mirror_root.is_absolute():
        mirror_root = repo_root / mirror_root
    if not work_root.is_absolute():
        work_root = repo_root / work_root
    if not db_path.is_absolute():
        db_path = repo_root / db_path
    if not log_path.is_absolute():
        log_path = repo_root / log_path

    token_file = Path(
        os.environ.get("CRM_AGENT_TOKEN_FILE")
        or server_raw.get("token_file")
        or "storage/agent.token"
    )
    if not token_file.is_absolute():
        token_file = repo_root / token_file
    server = ServerConfig(
        host=os.environ.get("CRM_AGENT_HOST") or server_raw.get("host") or "127.0.0.1",
        port=int(os.environ.get("CRM_AGENT_PORT") or server_raw.get("port") or 8787),
        token=os.environ.get("CRM_AGENT_TOKEN") or server_raw.get("token") or "",
        token_file=str(token_file),
    )

    organization_id = (
        os.environ.get("CRM_ORG_ID")
        or agent.get("organization_id")
        or supabase.get("org_id")
        or ""
    )

    sb = SupabaseConfig(
        url=(os.environ.get("SUPABASE_URL") or supabase.get("url") or "").rstrip("/"),
        service_role_key=os.environ.get("SUPABASE_SERVICE_ROLE_KEY")
        or supabase.get("service_role_key")
        or "",
        org_id=os.environ.get("CRM_ORG_ID") or supabase.get("org_id") or "",
        enabled=_bool(os.environ.get("SUPABASE_ENABLED"), bool(supabase.get("enabled", True))),
        batch_size=int(os.environ.get("SUPABASE_BATCH_SIZE") or supabase.get("batch_size") or 400),
        timeout_seconds=int(supabase.get("timeout_seconds") or 60),
    )

    return AgentConfig(
        repo_root=repo_root,
        backup_root=backup_root,
        company=company,
        mirror_root=mirror_root,
        work_root=work_root,
        db_path=db_path,
        log_path=log_path,
        stability_seconds=int(agent.get("stability_seconds") or 45),
        minimum_age_seconds=int(agent.get("minimum_age_seconds") or 30),
        require_zip_test=bool(agent.get("require_zip_test", True)),
        keep_extracted_sql=bool(agent.get("keep_extracted_sql", False)),
        poll_seconds=int(agent.get("poll_seconds") or 30),
        supabase=sb,
        server=server,
        organization_id=organization_id,
    )
