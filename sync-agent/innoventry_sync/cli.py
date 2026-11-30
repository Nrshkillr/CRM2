"""Command line interface for the sync agent.

Examples (run from the repository root):

    python -m innoventry_sync discover
    python -m innoventry_sync sync --dry-run
    python -m innoventry_sync sync
    python -m innoventry_sync watch
    python -m innoventry_sync status
    python -m innoventry_sync retry
"""
from __future__ import annotations

import argparse
import json
import logging
import sys
from pathlib import Path

from .backup import BackupError, discover_backups, discover_companies
from .config import load_config
from .pipeline import SyncPipeline
from .source import write_active_source


def configure_logging(log_path: Path) -> None:
    log_path.parent.mkdir(parents=True, exist_ok=True)
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s %(levelname)s %(name)s: %(message)s",
        handlers=[
            logging.FileHandler(log_path, encoding="utf-8"),
            logging.StreamHandler(sys.stdout),
        ],
    )


def print_json(value) -> None:
    print(json.dumps(value, indent=2, default=str))


def cmd_discover(args, config) -> int:
    candidates = discover_backups(config, args.company or config.company)
    rows = []
    for c in candidates[: args.limit]:
        primary = c.primary
        rows.append(
            {
                "folder": c.folder_name,
                "file": str(primary.path) if primary else None,
                "kind": primary.kind if primary else None,
                "zip_entry": primary.entry_name if primary else None,
                "size": primary.size if primary else None,
                "mtime": primary.mtime if primary else None,
                "problems": c.problems,
            }
        )
    if args.json:
        print_json(rows)
    else:
        for row in rows:
            size = row["size"] or 0
            print(f"{row['folder']}  {row['kind'] or '?':4}  {size/1024/1024:8.2f} MB  {row['file'] or ''}")
            for problem in row["problems"]:
                print(f"    ! {problem}")
    return 0


def cmd_companies(args, config) -> int:
    items = discover_companies(config)
    rows = [item.to_dict() for item in items]
    if args.json:
        print_json({"backupRoot": str(config.backup_root), "activeCompany": config.company, "companies": rows})
        return 0
    print(f"Backup root: {config.backup_root}")
    print(f"Connected company: {config.company}\n")
    for row in rows:
        marker = "*" if row["name"] == config.company else " "
        latest = f"{row['latestFolder'] or '-'} / {row['latestFile'] or '-'}"
        print(f"{marker} {row['name']}  backups={row['backupCount']}  latest={latest}")
        for problem in row["problems"]:
            print(f"    ! {problem}")
    if not rows:
        print("No company folders were found. Check INNOVENTRY_BACKUP_ROOT.")
    return 0


def cmd_use(args, config) -> int:
    source = write_active_source(
        config, company=args.company, backup_root=args.backup_root
    )
    print_json(source)
    print("\nSelected source saved. Restart the agent, or switch from CRM Settings, to activate it.")
    return 0


def cmd_token(args, config) -> int:
    from .local_server import resolve_token, rotate_token

    token = rotate_token(config) if args.rotate else resolve_token(config)
    print(token)
    if args.rotate:
        print("Token rotated. Restart any running agent so it uses the new token.")
    return 0


def cmd_status(args, config) -> int:
    pipeline = SyncPipeline(config)
    try:
        print_json(pipeline.status())
    finally:
        pipeline.close()
    return 0


def cmd_sync(args, config) -> int:
    pipeline = SyncPipeline(config)
    try:
        if args.all:
            results = pipeline.sync_all(
                company=args.company,
                oldest_first=not args.newest_first,
                dry_run=args.dry_run,
                force=args.force,
            )
            for result in results:
                print_json(result.__dict__)
        else:
            result = pipeline.sync(
                company=args.company,
                folder=args.folder,
                dry_run=args.dry_run,
                force=args.force,
                skip_wait=args.skip_wait,
            )
            print_json(result.__dict__)
        return 0 if result.status in {"imported", "dry-run", "duplicate"} else 1
    finally:
        pipeline.close()


def cmd_retry(args, config) -> int:
    pipeline = SyncPipeline(config)
    try:
        print_json(pipeline.retry_pending())
        return 0
    finally:
        pipeline.close()


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="innoventry-sync")
    parser.add_argument("--config", default=None, help="path to agent.toml")
    parser.add_argument("--company", default=None, help="override company")
    sub = parser.add_subparsers(dest="command", required=True)

    p = sub.add_parser("discover", help="list backup folders (read only)")
    p.add_argument("--limit", type=int, default=30)
    p.add_argument("--json", action="store_true")
    p.set_defaults(func=cmd_discover)

    p = sub.add_parser("status", help="show local mirror/sync status")
    p.set_defaults(func=cmd_status)

    p = sub.add_parser("sync", help="import the latest complete backup")
    p.add_argument("--dry-run", action="store_true")
    p.add_argument("--force", action="store_true", help="re-import even if checksum was seen")
    p.add_argument("--folder", default=None, help="specific dated backup folder")
    p.add_argument("--all", action="store_true", help="process every backup folder")
    p.add_argument("--newest-first", action="store_true")
    p.add_argument("--skip-wait", action="store_true", help="skip stability wait (not for production)")
    p.set_defaults(func=cmd_sync)

    p = sub.add_parser("retry", help="retry pending Supabase uploads")
    p.set_defaults(func=cmd_retry)

    p = sub.add_parser("watch", help="run the Windows background watcher")
    p.add_argument("--once", action="store_true", help="run one scan and exit")
    p.set_defaults(func=None)

    p = sub.add_parser("companies", help="list Innoventry companies and their latest backups")
    p.add_argument("--json", action="store_true")
    p.set_defaults(func=cmd_companies)

    p = sub.add_parser("use", help="select the company/backup root the CRM reads")
    p.add_argument("--company", required=True, help="exact company folder name")
    p.add_argument("--backup-root", default=None, help="optional alternate backup root folder")
    p.set_defaults(func=cmd_use)

    p = sub.add_parser("token", help="show or rotate the local agent token")
    p.add_argument("--rotate", action="store_true", help="generate a new token")
    p.set_defaults(func=cmd_token)

    p = sub.add_parser("serve", help="run the loopback connector used by CRM Settings")
    p.add_argument("--host", default=None, help="loopback host (default: 127.0.0.1)")
    p.add_argument("--port", type=int, default=None, help="port (default: 8787)")
    p.set_defaults(func=None)

    args = parser.parse_args(argv)

    try:
        config = load_config(args.config)
    except Exception as exc:
        print(f"configuration error: {exc}", file=sys.stderr)
        return 2
    configure_logging(config.log_path)

    if args.command == "watch":
        from .watcher import run_watch

        return run_watch(config, once=args.once)
    if args.command == "serve":
        from .local_server import serve

        serve(config, host=args.host, port=args.port)
        return 0
    try:
        return args.func(args, config)
    except (BackupError, ValueError) as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
