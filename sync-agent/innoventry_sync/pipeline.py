"""End-to-end backup -> CRM sync pipeline."""
from __future__ import annotations

import json
import logging
import shutil
import time
import traceback
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from .backup import (
    BackupCandidate,
    BackupError,
    cleanup_work,
    discover_backups,
    extract_backup,
    mirror_backup,
    wait_until_stable,
)
from .config import AgentConfig
from .h2dump import DumpError, load_dump
from .mapper import Mapper, NormalizedBatch
from .store import Store, now_iso
from .supabase_push import PushError, SupabasePusher

log = logging.getLogger(__name__)

DELETED_ENTITIES = {"customers", "suppliers", "products", "sales_invoices", "customer_payments"}


@dataclass
class SyncResult:
    status: str
    snapshot_id: str | None = None
    counts: dict[str, int] | None = None
    changes: dict[str, int] | None = None
    totals: dict[str, float] | None = None
    warnings: list[str] | None = None
    pushed: dict[str, int] | None = None
    error: str | None = None
    duration_seconds: float = 0.0


class SyncPipeline:
    def __init__(self, config: AgentConfig, store: Store | None = None):
        self.config = config
        config.ensure_directories()
        self.store = store or Store(config.db_path)
        self.pusher = SupabasePusher(config, self.store) if config.supabase.configured else None

    def close(self) -> None:
        if self.pusher:
            self.pusher.close()

    # ------------------------------------------------------------------ helpers
    def _select_candidate(self, company: str | None, folder: str | None) -> BackupCandidate:
        candidates = discover_backups(self.config, company)
        if folder:
            for c in candidates:
                if c.folder_name == folder:
                    return c
            raise BackupError(f"backup folder not found: {folder}")
        usable = [c for c in candidates if c.primary is not None]
        if not usable:
            problems = [p for c in candidates for p in c.problems]
            raise BackupError("no complete backup found" + (f": {problems[:3]}" if problems else ""))
        return usable[0]

    def _snapshot_dict(self, candidate: BackupCandidate, manifest: dict, batch: NormalizedBatch, dump) -> dict:
        diagnostics = dict(batch.diagnostics)
        if batch.company:
            diagnostics["company"] = batch.company
        return {
            "id": candidate.snapshot_id,
            "company": self.config.company,
            "folder": candidate.folder_name,
            "archive_sha256": manifest["sha256"],
            "dump_sha256": manifest.get("dump_sha256"),
            "source_path": manifest.get("source_path"),
            "mirrored_path": manifest.get("mirror_path"),
            "counts": batch.counts(),
            "diagnostics": diagnostics,
            "warnings": batch.warnings,
            "imported_at": now_iso(),
        }

    @staticmethod
    def _entities(batch: NormalizedBatch) -> dict[str, list[dict[str, Any]]]:
        return {
            "company": [batch.company] if batch.company else [],
            "customers": batch.customers,
            "suppliers": batch.suppliers,
            "products": batch.products,
            "sales_invoices": batch.sales_invoices,
            "customer_payments": batch.customer_payments,
            "purchase_invoices": batch.purchase_invoices,
            "supplier_payments": batch.supplier_payments,
            "returns": batch.returns,
        }

    def _validate_batch(self, batch: NormalizedBatch, dump) -> None:
        problems = dump.validate()
        if problems:
            raise DumpError("source dump validation failed: " + "; ".join(problems[:5]))
        invoice_ids = {i["source_id"] for i in batch.sales_invoices}
        for item in batch.sales_invoices:
            if not item.get("customer_source_id"):
                raise DumpError(f"invoice {item.get('invoice_number')} has no customer")
            if item.get("total_amount") is None:
                raise DumpError(f"invoice {item.get('invoice_number')} has no total")
        for payment in batch.customer_payments:
            if payment["invoice_source_id"] not in invoice_ids:
                raise DumpError(
                    f"payment {payment['source_id']} references unknown invoice {payment['invoice_source_id']}"
                )
        # Business sanity: an invoice may never have a negative received amount.
        for invoice in batch.sales_invoices:
            if invoice["received_amount"] < -0.01:
                raise DumpError(f"invoice {invoice['invoice_number']} has a negative received amount")

    def _push_if_possible(self, *, dry_run: bool) -> dict[str, int] | None:
        if dry_run or not self.pusher:
            return None
        return self.pusher.push_pending()

    # ------------------------------------------------------------------ main
    def sync(
        self,
        *,
        company: str | None = None,
        folder: str | None = None,
        dry_run: bool = False,
        force: bool = False,
        skip_wait: bool = False,
    ) -> SyncResult:
        started = time.monotonic()
        run_id = self.store.start_run(folder or "latest", "dry-run" if dry_run else "sync")
        candidate: BackupCandidate | None = None
        snapshot_id: str | None = None
        try:
            candidate = self._select_candidate(company, folder)
            snapshot_id = candidate.snapshot_id
            if not skip_wait:
                log.info("waiting for %s to settle", candidate.folder)
                wait_until_stable(
                    candidate,
                    settle_seconds=self.config.stability_seconds,
                    minimum_age_seconds=self.config.minimum_age_seconds,
                )
            from .backup import verify_candidate

            primary = verify_candidate(candidate, require_zip_test=self.config.require_zip_test)
            log.info("verified %s sha256=%s", primary.path, primary.sha256)

            existing = self.store.has_snapshot(primary.sha256 or "")
            if existing and not force:
                log.info("backup already imported (%s); retrying pending uploads", existing["id"])
                pushed = self._push_if_possible(dry_run=dry_run)
                result = SyncResult(
                    status="duplicate",
                    snapshot_id=existing["id"],
                    counts=json.loads(existing["counts_json"] or "{}"),
                    warnings=json.loads(existing["warnings_json"] or "[]"),
                    pushed=pushed,
                    duration_seconds=round(time.monotonic() - started, 2),
                )
                self.store.finish_run(run_id, "duplicate", {"snapshot": existing["id"]})
                return result

            manifest = mirror_backup(self.config, candidate)
            dump_path, _ = extract_backup(self.config, candidate, manifest)
            log.info("parsing %s", dump_path)
            dump = load_dump(dump_path)
            batch = Mapper(dump).map()
            self._validate_batch(batch, dump)
            snapshot = self._snapshot_dict(candidate, manifest, batch, dump)

            if dry_run:
                result = SyncResult(
                    status="dry-run",
                    snapshot_id=snapshot_id,
                    counts=batch.counts(),
                    totals=batch.diagnostics.get("totals"),
                    warnings=batch.warnings,
                    duration_seconds=round(time.monotonic() - started, 2),
                )
                self.store.finish_run(run_id, "dry-run", {"counts": result.counts, "totals": result.totals})
                return result

            applied = self.store.apply_batch(
                snapshot=snapshot,
                entities=self._entities(batch),
                deleted_entities=DELETED_ENTITIES,
            )
            pushed = self._push_if_possible(dry_run=False)
            result = SyncResult(
                status="imported",
                snapshot_id=snapshot_id,
                counts=applied.counts,
                changes=applied.changes,
                totals=batch.diagnostics.get("totals"),
                warnings=batch.warnings,
                pushed=pushed,
                duration_seconds=round(time.monotonic() - started, 2),
            )
            self.store.finish_run(run_id, "imported", {"counts": result.counts, "changes": result.changes})
            cleanup_work(self.config, candidate)
            return result
        except Exception as exc:
            log.exception("sync failed")
            self.store.finish_run(run_id, "failed", {}, error=f"{type(exc).__name__}: {exc}")
            return SyncResult(
                status="failed",
                snapshot_id=snapshot_id,
                error=f"{type(exc).__name__}: {exc}",
                duration_seconds=round(time.monotonic() - started, 2),
            )

    def sync_all(
        self,
        *,
        company: str | None = None,
        oldest_first: bool = True,
        dry_run: bool = False,
        force: bool = False,
    ) -> list[SyncResult]:
        candidates = [c for c in discover_backups(self.config, company) if c.primary is not None]
        candidates.sort(key=lambda c: c.folder_name, reverse=not oldest_first)
        results = []
        for candidate in candidates:
            if not force and candidate.primary and candidate.primary.sha256:
                pass
            results.append(
                self.sync(
                    company=company,
                    folder=candidate.folder_name,
                    dry_run=dry_run,
                    force=force,
                )
            )
            if results[-1].status == "failed":
                break
        return results

    def retry_pending(self) -> dict[str, int]:
        if not self.pusher:
            raise PushError("Supabase is not configured")
        return self.pusher.push_pending()

    def status(self) -> dict:
        stats = self.store.snapshot_stats()
        stats["supabase_configured"] = bool(self.pusher)
        stats["company"] = self.config.company
        stats["backup_root"] = str(self.config.backup_root)
        return stats
