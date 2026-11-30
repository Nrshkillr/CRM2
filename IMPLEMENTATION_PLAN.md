# Implementation plan

## Objective

Build a one-way wholesale CRM for a local Windows PC that reads Innoventry desktop backups without ever changing the source system. The backup is the source of truth for imported fields; the CRM owns operational fields such as reminders, dispatches, follow-ups, expenses, and notifications.

## Scope

### In scope

- Read-only discovery of dated backup folders under `C:\Innoventry\backup`.
- Stability wait, ZIP CRC validation, SHA-256 verification, H2 dump header check.
- Read-only copy into an isolated mirror and work directory.
- Dependency-free parsing of the H2 1.4.195 SQL text dump.
- Normalization of customers, suppliers, products, sales invoices, invoice items, and embedded payments.
- Deterministic UUID generation and idempotent local upserts.
- Local SQLite snapshots, change log, retry outbox, run history, and CRM-owned records.
- A loopback-only, token-protected agent HTTP service for the web app.
- Settings-driven connector configuration, connection test, status, and sync trigger.
- Next.js dashboard over the real local mirror with loading, error, and truthful empty states.
- Optional Supabase PostgREST push path with service-role credentials held only by the agent.

### Out of scope / deferred

- Writing anything back to Innoventry.
- Purchase and return import: source records are absent in the verified snapshot.
- Opening-stock reconciliation for negative net stock movements.
- Automated resolution of payment/received mismatches; these need business review.
- Live Supabase deployment and validation until credentials are supplied.

## Key design decisions

| Decision | Rationale |
|---|---|
| Parse a copied H2 SQL dump, not the live H2 database | Guarantees the original database and backups are never opened for write. |
| Dependency-free Python text parser | No H2 JDBC/driver dependency; no SQL is executed. |
| Wait for size/mtime stability before verification | Avoids importing a partially written backup. |
| Verify ZIP CRC, archive SHA-256, and H2 header | Detects corruption and wrong-format files before parsing. |
| Deterministic UUIDv5 from org + entity + source ID | Safe retries and stable cross-table references. Namespace must remain fixed. |
| SQLite cache plus outbox | Local recovery, change detection, and retry without source rewrites. |
| Loopback-only agent with bearer token | The web app can read real data without exposing source paths or secrets to the browser. |
| Token stored outside the web root | The browser receives only a masked token in Settings; the real token stays server-side. |
| Source payloads and `crm_records` stored separately | Imported financial fields cannot be overwritten by local edits, or local edits by later syncs. |
| Truthful empty states | No synthetic purchases, returns, customers, or invoices are generated. |

## Delivery sequence

The detailed phase status is in [docs/PHASES.md](docs/PHASES.md).

1. **Discovery and safety** — locate backups, enforce read-only access, wait for stability.
2. **Verification and mirroring** — CRC/hash/header checks, isolated copy, manifest.
3. **Parsing and validation** — H2 schema/row parsing, declared-count validation.
4. **Mapping** — explicit source-to-CRM field mapping; product, party, sales, payment entities.
5. **Local persistence** — snapshots, records, changes, outbox, run history, CRM-owned records.
6. **Local connector** — loopback HTTP service, token auth, Settings save/test/sync flow.
7. **Web application** — App Router dashboard, local repository, permissions, CSV export, health route.
8. **Cloud push (optional)** — deterministic upserts via PostgREST when credentials exist.
9. **Verification** — Python unit tests, typecheck, build, local smoke tests, hash checks.

## Current implementation state

Completed locally:

- Backup detection, stability wait, verification, mirroring, and extraction.
- H2 parser and declared-count validation for the verified backup.
- Mapper for customers, suppliers, products, sales invoices, items, and payments.
- SQLite store with snapshots, changes, outbox, run history, and CRM-owned records.
- Loopback agent service with token auth and sync trigger.
- Web Settings connector with masked token display, test connection, status, and sync action.
- Web dashboard over real mirrored records, with truthful purchase/return empty states.
- 30 Python unit tests covering parsing, mapping, store behavior, configuration, source switching, token rotation, and the connector service.

Verified real import totals are documented in [README.md](README.md) and [INNOVENTRY_BACKUP_ANALYSIS.md](INNOVENTRY_BACKUP_ANALYSIS.md).

## Remaining work

1. **Data review with the business**
   - Review the two invoices with payment/received mismatches.
   - Establish opening-stock values for products with negative net movement.
   - Confirm treatment of cancelled/deleted source transactions.

2. **Operational hardening**
   - Run the agent under a Windows service or scheduled task.
   - Restrict filesystem permissions on `storage/` and rotate the local token if exposed.
   - Add alerting for failed sync runs and stuck outbox rows.

3. **Optional cloud enablement**
   - Create/link a Supabase project and apply the three migration files.
   - Configure agent credentials, create an organization, then run `retry` to drain the outbox.
   - Validate RLS, roles, and cross-org isolation before any hosted deployment.

4. **Future source coverage**
   - Inspect purchase/return schemas if such records appear in a future backup.
   - Extend the mapper and tests only after real source evidence exists.

## Acceptance criteria

- Source backup checksums remain unchanged after any number of sync runs.
- The agent refuses non-loopback bind addresses and requests without a valid bearer token.
- Settings can save, test, and trigger a sync without exposing the token to the browser.
- The web app renders real mirrored records and truthful empty states without synthetic data.
- CRM-owned edits survive a later backup sync; imported financial fields are never overwritten by CRM edits.
- Repeated archive checksums return `duplicate`, not a second import.
- `python -m unittest discover -s sync-agent/tests -v`, `npm.cmd run typecheck`, and `npm.cmd run build` succeed.
- `/api/health` reports `mode: "local-agent"` and the connector state.
- `/api/export/sales` returns a UTF-8 BOM CSV for the current repository.
