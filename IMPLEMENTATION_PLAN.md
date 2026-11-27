# Implementation plan

## Objective

Build a one-way wholesale CRM that reads Innoventry desktop backups without ever changing the source system. The backup is the source of truth for imported fields; the CRM owns operational fields such as notes, tags, dispatch, reminders, and follow-ups.

## Scope

### In scope

- Read-only discovery of dated backup folders under `C:\Innoventry\backup`.
- Stability wait, ZIP CRC validation, SHA-256 verification, H2 dump header check.
- Read-only copy into an isolated mirror and work directory.
- Dependency-free parsing of the H2 1.4.195 SQL text dump.
- Normalization of customers, suppliers, products, sales invoices, invoice items, and embedded payments.
- Deterministic UUID generation and idempotent local upserts.
- Local SQLite snapshot, change log, retry outbox, and run history.
- Supabase PostgREST push path with service-role credentials held only by the agent.
- Next.js dashboard with anonymized demo mode and Supabase live mode.
- Supabase schema, RLS policies, role policies, reporting views, and imported-field protection.

### Out of scope / deferred

- Writing anything back to Innoventry.
- Purchase and return import: source records are absent in the verified snapshot.
- Opening-stock reconciliation for negative net stock movements.
- Automated resolution of payment/received mismatches; these need business review.
- Live cloud deployment and validation until Supabase credentials are supplied.

## Key design decisions

| Decision | Rationale |
|---|---|
| Parse a copied H2 SQL dump, not the live H2 database | Guarantees the original database and backups are never opened for write. |
| Dependency-free Python text parser | No H2 JDBC/driver dependency; no SQL is executed. |
| Wait for size/mtime stability before verification | Avoids importing a partially written backup. |
| Verify ZIP CRC, archive SHA-256, and H2 header | Detects corruption and wrong-format files before parsing. |
| Deterministic UUIDv5 from org + entity + source ID | Safe retries and stable cross-table references. Namespace must remain fixed. |
| SQLite cache plus outbox | Local recovery, change detection, and upload retry without source rewrites. |
| Source-owned payloads only | CRM-owned columns are never included in sync upserts. |
| Anon key in browser, service role on agent/server | Enforces RLS and prevents privilege escalation from the client. |
| Trigger protection for imported invoice fields | Browser edits cannot overwrite imported financial values; service role can refresh them. |

## Delivery sequence

The detailed phase status is in [docs/PHASES.md](docs/PHASES.md).

1. **Discovery and safety** — locate backups, enforce read-only access, wait for stability.
2. **Verification and mirroring** — CRC/hash/header checks, isolated copy, manifest.
3. **Parsing and validation** — H2 schema/row parsing, declared-count validation.
4. **Mapping** — explicit source-to-CRM field mapping; product, party, sales, payment entities.
5. **Local persistence** — snapshots, records, changes, outbox, run history.
6. **Cloud sync** — deterministic upserts via PostgREST, retry, snapshot status.
7. **Web application** — App Router dashboard, repositories, auth, permissions, export.
8. **Database policy** — schema, RLS, roles, views, imported-field guard.
9. **Verification** — Python unit tests, typecheck, build, local smoke tests, hash checks; cloud tests pending credentials.

## Current implementation state

Completed locally:

- Backup detection, stability wait, verification, mirroring, and extraction.
- H2 parser and declared-count validation for the verified backup.
- Mapper for customers, suppliers, products, sales invoices, items, and payments.
- SQLite store with 1,862 pending outbox rows after the real import.
- Next.js app, demo dataset, API routes, and production build.
- Migration files covering schema, RLS/roles, and reporting views.

Verified real import totals are documented in [README.md](README.md) and [INNOVENTRY_BACKUP_ANALYSIS.md](INNOVENTRY_BACKUP_ANALYSIS.md).

## Remaining work

1. **Supabase enablement**
   - Create/link a Supabase project.
   - Apply `0001_schema.sql`, `0002_rls.sql`, `0003_views.sql` in order.
   - Configure agent and web environment variables.
   - Create an organization/profile, then run `retry` to drain the outbox.
   - Validate RLS with multiple roles and confirm audit entries.

2. **Data review with the business**
   - Review the two invoices with payment/received mismatches.
   - Establish opening-stock values for products with negative net movement.
   - Confirm treatment of cancelled/deleted source transactions.

3. **Future source coverage**
   - Inspect purchase/return schemas if such records appear in a future backup.
   - Extend the mapper and tests only after real source evidence exists.

4. **Operational hardening**
   - Run the agent under a Windows service or scheduled task.
   - Restrict access to the service-role key and log files.
   - Add alerting for failed sync runs and stuck outbox rows.
   - Validate Vercel deployment after credentials are available. No deployment is claimed here.

## Acceptance criteria

- Source backup checksums remain unchanged after any number of sync runs.
- `status` reports the imported snapshot and pending outbox count accurately.
- A duplicate sync returns `duplicate`, not a second import.
- `sync --dry-run` reports counts and totals without writing CRM records.
- `npm.cmd run typecheck` and `npm.cmd run build` succeed.
- `/api/health` reports the expected mode and configuration state.
- `/api/export/sales` returns a UTF-8 BOM CSV for the current repository.
- In live mode, imported financial fields cannot be changed by an authenticated browser client, and CRM-only fields survive re-import.
