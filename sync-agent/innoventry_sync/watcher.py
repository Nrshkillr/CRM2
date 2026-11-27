"""Windows background watcher.

Uses Watchdog when available to react immediately to a new backup folder, and a
periodic scan as a safety net (covers restarts, missed events and network
recovery).  Each cycle calls the same idempotent pipeline as the CLI.
"""
from __future__ import annotations

import logging
import threading
import time

from .backup import BackupError
from .config import AgentConfig
from .pipeline import SyncPipeline

log = logging.getLogger(__name__)


class _Handler:
    def __init__(self, event: threading.Event):
        self.event = event

    def dispatch(self, event):  # watchdog calls this for every event type
        if getattr(event, "is_directory", False) and event.event_type in {"created", "moved"}:
            self.event.set()
        elif not getattr(event, "is_directory", False) and event.event_type in {"created", "closed", "moved"}:
            self.event.set()


def _observe(config: AgentConfig, event: threading.Event):
    try:
        from watchdog.events import FileSystemEventHandler
        from watchdog.observers import Observer
    except Exception as exc:  # pragma: no cover - optional dependency
        log.warning("Watchdog is not installed (%s); falling back to polling", exc)
        return None, None

    class Handler(FileSystemEventHandler, _Handler):
        def __init__(self):
            FileSystemEventHandler.__init__(self)
            _Handler.__init__(self, event)

        def dispatch(self, fs_event):
            return _Handler.dispatch(self, fs_event)

    observer = Observer()
    observer.schedule(Handler(), str(config.company_dir), recursive=True)
    observer.daemon = True
    observer.start()
    log.info("watching %s", config.company_dir)
    return observer, Handler


def run_watch(config: AgentConfig, once: bool = False) -> int:
    config.ensure_directories()
    wake = threading.Event()
    observer, _ = _observe(config, wake)
    pipeline = SyncPipeline(config)
    try:
        if once:
            result = pipeline.sync()
            log.info("single scan: %s", result.status)
            if result.status == "failed":
                log.error(result.error)
                return 1
            pipeline.retry_pending()
            return 0

        log.info("sync agent started for %s", config.company)
        while True:
            try:
                result = pipeline.sync()
                if result.status == "imported":
                    log.info("imported %s: %s", result.snapshot_id, result.counts)
                elif result.status == "failed":
                    log.error("sync failed: %s", result.error)
                # Upload retries are independent of a new backup arriving.
                try:
                    pipeline.retry_pending()
                except Exception as exc:
                    log.warning("pending upload retry failed: %s", exc)
            except BackupError as exc:
                log.warning("backup not ready: %s", exc)
            except Exception:
                log.exception("unexpected sync loop error")

            wake.wait(timeout=config.poll_seconds)
            wake.clear()
    finally:
        if observer:
            observer.stop()
            observer.join(timeout=5)
        pipeline.close()
