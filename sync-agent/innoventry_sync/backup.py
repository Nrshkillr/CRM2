"""Read-only discovery, verification, mirroring and extraction of backups.

Hard rules enforced here:

* The Innoventry backup folder is only ever opened for reading.
* Every file is copied to the CRM mirror before it is parsed.
* A backup is not processed until its size and mtime have been stable for a
  configurable period, its ZIP container passes a CRC test, and the SQL entry
  has a recognised H2 dump header.
* Source files are never deleted, renamed, moved or overwritten.
"""
from __future__ import annotations

import hashlib
import json
import logging
import os
import shutil
import time
import zipfile
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Iterable

from .config import AgentConfig

log = logging.getLogger(__name__)

H2_HEADER_MARKERS = (
    "CREATE USER IF NOT EXISTS",
    "CREATE SEQUENCE PUBLIC.SYSTEM_SEQUENCE_",
    "CREATE CACHED TABLE PUBLIC.",
    "CREATE MEMORY TABLE PUBLIC.",
)


class BackupError(Exception):
    pass


@dataclass
class BackupFile:
    path: Path
    kind: str  # "zip" or "sql"
    entry_name: str | None = None
    size: int = 0
    mtime: float = 0.0
    sha256: str | None = None


@dataclass
class BackupCandidate:
    company: str
    folder_name: str
    folder: Path
    files: list[BackupFile] = field(default_factory=list)
    detected_at: str = ""
    problems: list[str] = field(default_factory=list)

    @property
    def snapshot_id(self) -> str:
        return f"{self.company}::{self.folder_name}"

    @property
    def primary(self) -> BackupFile | None:
        # Prefer the ZIP produced by the Innoventry backup dialog.
        for f in self.files:
            if f.kind == "zip":
                return f
        return self.files[0] if self.files else None


@dataclass
class CompanySummary:
    name: str
    folder: Path
    backup_count: int
    latest_folder: str | None = None
    latest_file: str | None = None
    problems: list[str] = field(default_factory=list)

    def to_dict(self) -> dict[str, Any]:
        return {
            "name": self.name,
            "folder": str(self.folder),
            "backupCount": self.backup_count,
            "latestFolder": self.latest_folder,
            "latestFile": self.latest_file,
            "problems": self.problems,
        }


def sha256_file(path: Path, chunk_size: int = 1024 * 1024) -> str:
    digest = hashlib.sha256()
    with open(path, "rb") as fh:
        while True:
            chunk = fh.read(chunk_size)
            if not chunk:
                break
            digest.update(chunk)
    return digest.hexdigest()


def _looks_like_h2_dump(text: str) -> bool:
    head = text[:8192]
    return any(marker in head for marker in H2_HEADER_MARKERS)


def inspect_zip(path: Path) -> tuple[str, int]:
    try:
        with zipfile.ZipFile(path) as zf:
            bad = zf.testzip()
            if bad:
                raise BackupError(f"ZIP CRC check failed for member {bad}")
            entries = [i for i in zf.infolist() if not i.is_dir() and i.filename.lower().endswith(".sql")]
            if not entries:
                raise BackupError("ZIP contains no .sql entry")
            entry = max(entries, key=lambda i: i.file_size)
            if entry.file_size < 1024:
                raise BackupError(f"SQL entry is too small ({entry.file_size} bytes)")
            with zf.open(entry) as fh:
                head = fh.read(8192).decode("utf-8-sig", "replace")
            if not _looks_like_h2_dump(head):
                raise BackupError("SQL entry does not look like an H2 dump")
            return entry.filename, entry.file_size
    except zipfile.BadZipFile as exc:
        raise BackupError(f"invalid ZIP: {exc}") from exc


def inspect_plain_sql(path: Path) -> None:
    if path.stat().st_size < 1024:
        raise BackupError("SQL dump is too small")
    with open(path, "r", encoding="utf-8-sig", errors="replace") as fh:
        head = fh.read(8192)
    if not _looks_like_h2_dump(head):
        raise BackupError("SQL file does not look like an H2 dump")


def discover_backups(config: AgentConfig, company: str | None = None) -> list[BackupCandidate]:
    """List backup folders for a company without modifying anything."""
    company = company or config.company
    company_dir = config.backup_root / company
    if not company_dir.is_dir():
        raise BackupError(f"backup folder not found (read access required): {company_dir}")

    candidates: list[BackupCandidate] = []
    for folder in sorted(company_dir.iterdir(), key=lambda p: p.name, reverse=True):
        if not folder.is_dir():
            continue
        candidate = BackupCandidate(company=company, folder_name=folder.name, folder=folder)
        candidates.append(candidate)
        sqls = [p for p in folder.iterdir() if p.is_file() and p.suffix.lower() == ".sql"]
        zips = [p for p in folder.iterdir() if p.is_file() and p.suffix.lower() == ".zip"]
        for path in zips:
            try:
                entry, inner_size = inspect_zip(path)
                st = path.stat()
                candidate.files.append(
                    BackupFile(path=path, kind="zip", entry_name=entry, size=st.st_size, mtime=st.st_mtime)
                )
            except BackupError as exc:
                candidate.problems.append(f"{path.name}: {exc}")
        for path in sqls:
            try:
                inspect_plain_sql(path)
                st = path.stat()
                candidate.files.append(BackupFile(path=path, kind="sql", size=st.st_size, mtime=st.st_mtime))
            except BackupError as exc:
                candidate.problems.append(f"{path.name}: {exc}")
        if not candidate.files and not candidate.problems:
            candidate.problems.append("no .zip or .sql backup file in folder")
    return candidates


def discover_companies(config: AgentConfig) -> list[CompanySummary]:
    """List company folders and their most recent backup without modifying them."""
    root = config.backup_root
    if not root.is_dir():
        raise BackupError(f"backup root not found (read access required): {root}")
    summaries: list[CompanySummary] = []
    for folder in sorted(root.iterdir(), key=lambda p: p.name):
        if not folder.is_dir():
            continue
        backups: list[tuple[str, Path]] = []
        problems: list[str] = []
        try:
            for backup_folder in folder.iterdir():
                if not backup_folder.is_dir():
                    continue
                files = [
                    p
                    for p in backup_folder.iterdir()
                    if p.is_file()
                    and p.suffix.lower() in {".zip", ".sql"}
                    and p.stat().st_size > 1024
                ]
                if files:
                    backups.append((backup_folder.name, max(files, key=lambda p: p.stat().st_mtime)))
        except OSError as exc:
            problems.append(f"cannot list backups: {exc}")
        backups.sort(key=lambda item: item[0], reverse=True)
        latest = backups[0] if backups else None
        if not latest and not problems:
            problems.append("no backup files found")
        summaries.append(
            CompanySummary(
                name=folder.name,
                folder=folder,
                backup_count=len(backups),
                latest_folder=latest[0] if latest else None,
                latest_file=latest[1].name if latest else None,
                problems=problems,
            )
        )
    return summaries


def wait_until_stable(
    candidate: BackupCandidate,
    *,
    settle_seconds: int,
    minimum_age_seconds: int = 0,
    poll_seconds: float = 5.0,
    timeout_seconds: int = 900,
) -> None:
    """Block until the candidate's files stop changing.

    Backup software may create the folder before it has finished writing, so
    parsing immediately can produce a partial SQL file.  We require the size
    and mtime to remain unchanged for ``settle_seconds`` and the file to be at
    least ``minimum_age_seconds`` old.
    """
    primary = candidate.primary
    if primary is None:
        raise BackupError(f"{candidate.folder}: no usable backup file")

    started = time.monotonic()
    stable_since: float | None = None
    last_signature: tuple[int, float] | None = None
    while True:
        try:
            st = primary.path.stat()
        except FileNotFoundError as exc:  # pragma: no cover - defensive
            raise BackupError(f"backup file disappeared: {primary.path}") from exc
        signature = (st.st_size, st.st_mtime)
        now = time.monotonic()
        age = time.time() - st.st_mtime
        if signature != last_signature:
            last_signature = signature
            stable_since = now
        if (
            stable_since is not None
            and now - stable_since >= settle_seconds
            and age >= minimum_age_seconds
        ):
            return
        if now - started > timeout_seconds:
            raise BackupError(f"timed out waiting for backup to settle: {primary.path}")
        time.sleep(poll_seconds)


def verify_candidate(candidate: BackupCandidate, *, require_zip_test: bool = True) -> BackupFile:
    primary = candidate.primary
    if primary is None:
        raise BackupError("no backup file selected")
    if primary.kind == "zip":
        if require_zip_test:
            inspect_zip(primary.path)
    else:
        inspect_plain_sql(primary.path)
    primary.sha256 = sha256_file(primary.path)
    primary.size = primary.path.stat().st_size
    primary.mtime = primary.path.stat().st_mtime
    return primary


def _atomic_copy(source: Path, destination: Path) -> None:
    destination.parent.mkdir(parents=True, exist_ok=True)
    tmp = destination.with_name(destination.name + ".partial")
    if tmp.exists():
        tmp.unlink()
    # Read the source and write only into the CRM mirror.
    with open(source, "rb") as src, open(tmp, "wb") as dst:
        while True:
            chunk = src.read(1024 * 1024)
            if not chunk:
                break
            dst.write(chunk)
        dst.flush()
        os.fsync(dst.fileno())
    os.replace(tmp, destination)


def mirror_backup(config: AgentConfig, candidate: BackupCandidate) -> dict:
    """Copy the verified backup into the CRM mirror and write a manifest."""
    primary = candidate.primary
    if primary is None:
        raise BackupError("no backup file")
    if not primary.sha256:
        verify_candidate(candidate, require_zip_test=config.require_zip_test)

    target_dir = config.mirror_company_dir / candidate.folder_name
    target_dir.mkdir(parents=True, exist_ok=True)
    target = target_dir / primary.path.name

    if target.exists():
        if sha256_file(target) != primary.sha256:
            raise BackupError(f"mirror file exists with a different checksum: {target}")
    else:
        _atomic_copy(primary.path, target)
        if sha256_file(target) != primary.sha256:
            raise BackupError(f"mirror checksum mismatch after copy: {target}")

    manifest = {
        "snapshot_id": candidate.snapshot_id,
        "company": candidate.company,
        "backup_folder": candidate.folder_name,
        "source_path": str(primary.path),
        "source_name": primary.path.name,
        "source_kind": primary.kind,
        "zip_entry": primary.entry_name,
        "source_size": primary.size,
        "source_mtime": primary.mtime,
        "sha256": primary.sha256,
        "mirror_path": str(target),
        "mirrored_at": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
        "read_only_source": True,
    }
    manifest_path = target_dir / "manifest.json"
    manifest_path.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    return manifest


def extract_backup(config: AgentConfig, candidate: BackupCandidate, manifest: dict) -> tuple[Path, str]:
    """Extract the SQL dump into an isolated work directory under the repo."""
    primary = candidate.primary
    if primary is None:
        raise BackupError("no backup file")
    work_dir = config.work_root / config.company_slug / candidate.folder_name / "source"
    work_dir.mkdir(parents=True, exist_ok=True)
    target = work_dir / "backup.h2.sql"

    if primary.kind == "zip":
        with zipfile.ZipFile(primary.path) as zf:
            entry_name = primary.entry_name or ""
            info = zf.getinfo(entry_name)
            # Only extract our known entry, never anything with a path.
            if Path(entry_name).name != entry_name:
                raise BackupError(f"refusing unsafe ZIP entry name: {entry_name}")
            with zf.open(info) as src, open(target, "wb") as dst:
                shutil.copyfileobj(src, dst, length=1024 * 1024)
    else:
        _atomic_copy(primary.path, target)

    dump_sha = sha256_file(target)
    manifest["dump_path"] = str(target)
    manifest["dump_sha256"] = dump_sha
    manifest["dump_size"] = target.stat().st_size
    manifest_path = config.mirror_company_dir / candidate.folder_name / "manifest.json"
    manifest_path.write_text(json.dumps(manifest, indent=2), encoding="utf-8")

    if not config.keep_extracted_sql:
        # The dump is intentionally kept under storage/work until the caller
        # has finished parsing; cleanup is handled by the pipeline.
        pass
    return target, dump_sha


def cleanup_work(config: AgentConfig, candidate: BackupCandidate) -> None:
    if config.keep_extracted_sql:
        return
    work_dir = config.work_root / config.company_slug / candidate.folder_name / "source"
    if work_dir.exists():
        for path in work_dir.iterdir():
            if path.is_file():
                path.unlink()
        try:
            work_dir.rmdir()
        except OSError:
            pass


def find_latest_complete(config: AgentConfig, company: str | None = None) -> BackupCandidate:
    candidates = discover_backups(config, company)
    usable = [c for c in candidates if c.primary is not None]
    if not usable:
        raise BackupError("no complete backup found")
    return usable[0]
