# Implementation phases

Status labels:

- **Complete locally** — implemented and exercised against the real local backup.
- **Defined, not live-validated** — code/SQL exists but requires Supabase credentials to verify.
- **Deferred** — requires business input or new source evidence.

## Summary

| Phase | Focus | Status |
|---:|---|---|
| 1 | Backup discovery and source protection | Complete locally |
| 2 | Verification, mirroring, and extraction | Complete locally |
| 3 | H2 dump parsing and validation | Complete locally |
| 4 | Source-to-CRM normalization | Complete locally with known data limitations |
| 5 | Local cache, changes, and outbox | Complete locally |
| 6 | Supabase PostgREST push | Implemented, not live-validated |
| 7 | Web application and API | Complete locally in demo mode; live mode not validated |
| 8 | Database schema, RLS, and policies | Defined; not live-validated |
| 9 | Verification and rollout | Local checks complete; cloud deployment pending |

## Phase 1 — Backup discovery and source protection

**Goal:** find dated backups and guarantee read-only access.

**Implemented:** `discover_backups()` lists folders for the configured company, prefers the ZIP, checks header markers, and reports problems. Paths are configurable via environment variables. Mirror/work paths default outside `C:\Innoventry`.

**Acceptance:** source files are never opened for write, moved, renamed, or deleted. Confirmed by the read-only implementation and manifest.

## Phase 2 — Verification, mirroring, and extraction

**Goal:** reject incomplete or corrupt backups before parsing.

**Implemented:** stability wait (45 seconds settle, 30 seconds minimum age), ZIP CRC test, archive SHA-256, manifest creation, atomic copy with copy-hash check, and extraction of only the known flat `backup.h2.sql` entry.

**Evidence:** archive `86c0cc…042a`; inner dump `0745fa…4d2d`; mirror manifest records `read_only_source: true`.

**Acceptance:** a copy with a mismatched checksum is rejected; an existing mirror with a different checksum is rejected.

## Phase 3 — H2 dump parsing and validation

**Goal:** parse H2 1.4.195 SQL text without executing it or requiring a driver.

**Implemented:** dependency-free parser for `CREATE TABLE`, `INSERT ... VALUES`, quoted strings, typed literals, and H2 declared-count comments. `docs/source_schema.json` records 316 tables and 48,638 rows.

**Evidence:** zero declared-count mismatches for the verified snapshot.

**Acceptance:** any declared-count mismatch, unbalanced row, or missing INSERT data fails the import.

## Phase 4 — Source-to-CRM normalization

**Goal:** map observed source fields into CRM entities without inventing source data.

**Implemented:**

- `SaleOrderTx` invoices; not `QuotationTx` or `OpeningBalanceTx`.
- Invoice lines joined via `INV_ITEM_LINE.ID = TS_TAXABLE_LINE.ID`, `TID` as invoice, `TAXABLEENTITY_ID` as product.
- Payments embedded in `AC_PAYMENT_LINE.TID`.
- Customers from `AC_LEDGER` group `Sundry Debtors`; GSTIN from `VATNUMBER`; contacts from `BA_CONTACT`.
- Deterministic amounts, dates, statuses, and references.

**Evidence:** 226 customers, 1 supplier, 338 products, 856 invoices, 3,759 items, 441 payments.

**Known limitations:** purchases/returns absent; two payment/received mismatches; stock movements negative without opening-stock reconciliation.

## Phase 5 — Local cache, changes, and outbox

**Goal:** retain a recoverable local record of imported data and uploads.

**Implemented:** SQLite tables for `snapshots`, `records`, `changes`, `outbox`, and `sync_runs`. Canonical JSON hashing detects new/updated/unchanged/removed records. Full-snapshot entities mark missing records deleted rather than physically deleting them.

**Evidence:** snapshot status `imported`; 1,862 outbox records pending.

**Acceptance:** duplicate archive checksum yields `duplicate`; dry-run writes no CRM records; retries are tracked with attempts and errors.

## Phase 6 — Supabase PostgREST push

**Goal:** upload normalized records idempotently when credentials exist.

**Implemented:** service-role HTTP client, deterministic UUIDv5 IDs from `org_id:entity:source_id`, stable table order, batch size 400, merge-duplicates upserts, retry/backoff, outbox marking, and snapshot push status.

**Status:** code is present but **not live-validated**; no credentials were available and no rows were pushed.

**Acceptance (pending):** all pending outbox rows drain, snapshot is marked pushed, and a re-run does not duplicate rows.

## Phase 7 — Web application and API

**Goal:** provide a dashboard over local demo data or live Supabase data.

**Implemented:** Next.js 16 App Router, TypeScript, Tailwind 4, SSR repositories, auth/onboarding/login pages, permission helpers, CSV export, and health endpoint. Demo mode uses anonymized data and fixed date `2026-11-26`.

**Evidence:** typecheck and build artifacts exist; demo snapshot contains the imported structure with anonymized identities.

**Acceptance:** representative routes, `/api/health`, and `/api/export/sales` pass the checklist in [DEPLOYMENT.md](DEPLOYMENT.md). Live auth and RLS checks remain pending.

## Phase 8 — Database schema, RLS, and policies

**Goal:** isolate organizations and protect imported values.

**Implemented in migrations:**

- `0001_schema.sql`: tables, indexes, updated-at trigger, imported-invoice guard.
- `0002_rls.sql`: org-scoped RLS, role helpers, role-based write policies, service-role-only sync tables.
- `0003_views.sql`: dashboard, monthly sales, customer sales, receivables, ageing, product sales, ledgers, dispatch views.

**Status:** defined but not applied/validated against a live Supabase project.

**Acceptance (pending):** policies are active, cross-org reads fail, viewer edits fail, and CRM-only fields survive re-import.

## Phase 9 — Verification and rollout

**Goal:** prove local correctness and prepare a safe rollout.

**Complete locally:** hash verification, agent status, source inventory, 19 Python unit tests, typecheck, build, demo smoke tests, API checks.

**Pending:** apply migrations, configure env vars, create organization/profile, drain outbox, validate RLS/auth, then deploy the web app to Vercel. **No deployment or live Supabase validation has happened.**
