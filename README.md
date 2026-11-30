# Tradebook — Innoventry read-only wholesale CRM

Tradebook is a local Windows wholesale CRM that reads **Innoventry desktop backups** through a narrow loopback agent. The flow is strictly one-way: source backups are verified, copied, and parsed; the agent writes only to its own SQLite mirror and CRM-owned workflow records. **Original Innoventry databases and backups are never modified, moved, deleted, or overwritten.**

## Current status

- A real backup for **LIBERTY ENTERPRISES GST** was discovered, verified, copied, parsed, and imported locally.
- The web app reads that mirror through a loopback-only, token-protected connector configured in **Settings**.
- Purchases and returns are shown as empty states because the verified source dump contains no such records. No synthetic data is generated.
- The optional Supabase push path remains available in the agent, but the local app does not require, expose, or depend on Supabase credentials.

## Real import results

Snapshot: `LIBERTY ENTERPRISES GST::2026-11-25_21_33_33` — status `imported`.

| Measure | Value |
|---|---:|
| Customers | 226 |
| Suppliers | 1 |
| Products | 338 |
| Sales invoices | 856 |
| Invoice items | 3,759 |
| Customer payments | 441 |
| Sales | Rs 8,723,678 |
| Received | Rs 3,172,969 |
| Outstanding | Rs 5,545,299 |
| Pending outbox records | 1,862 |

The pending outbox is expected: no Supabase credentials were used, so no cloud upload was attempted.

## Architecture

```text
Innoventry backup folder (read-only)
  -> backup discovery and stability wait
  -> ZIP CRC + SHA-256 + H2 header verification
  -> read-only copy into an isolated mirror/work area
  -> dependency-free H2 SQL dump parser
  -> normalization and deterministic UUIDs
  -> SQLite snapshots / records / changes / outbox
  -> loopback JSON agent (127.0.0.1, bearer token)
  -> Next.js web dashboard
  -> optional Supabase PostgREST push (not required locally)
```

Parsing reads copied files under `storage/mirror` and `storage/work`. The source path `C:\Innoventry\backup\LIBERTY ENTERPRISES GST\2026-11-25_21_33_33\backup.sql.zip` is opened only for reading.

## Repository layout

| Path | Purpose |
|---|---|
| `sync-agent/innoventry_sync/` | Backup verification, parser, mapper, SQLite store, loopback service, optional pusher, watcher |
| `sync-agent/innoventry_sync/local_server.py` | Loopback connector with `/health`, `/status`, `/dataset`, `/discover`, `/sync`, `/retry`, `/crm` |
| `sync-agent/config/agent.toml` | Local agent settings; prefer environment variables for secrets |
| `web/src/app/` | Next.js App Router pages, Settings connector panel, and API routes |
| `web/src/lib/agent/` | Server-only connector configuration and HTTP client |
| `web/src/lib/data/local-agent.ts` | Maps real mirror records to the CRM data contracts |
| `web/src/lib/data/types.ts` | Shared CRM data types |
| `supabase/migrations/` | Optional schema/RLS/view definitions; not part of the local runtime |
| `storage/` | Generated mirror, work files, SQLite cache, token, connector config, and logs — do not edit by hand |
| `docs/source_schema.json` | Inventory of the parsed source dump: 316 tables, 48,638 rows, zero declared-count mismatches |

## Quick start (Windows)

From the repository root:

```powershell
$env:PYTHONPATH="sync-agent"
python -m innoventry_sync companies
python -m innoventry_sync use --company "LIBERTY ENTERPRISES GST"
python -m innoventry_sync token
python -m innoventry_sync status
python -m innoventry_sync serve
```

`companies` lists every company folder found under the backup root and marks the active one. `use` selects a company/backup root and stores the choice in `storage/active-source.json`. Each company has its own SQLite database, so records can never be mixed. `token` prints the current token; `token --rotate` generates a new one.

`serve` binds only to `127.0.0.1:8787` and prints a bearer token on first run. The token is saved in `storage/agent.token` and is never sent to the browser. In VS Code, use the task **CRM: Agent serve (Settings connector)**.

From `web/`:

```powershell
npm.cmd run typecheck
npm.cmd run build
npm.cmd run dev
```

Open `http://localhost:3000`, go to **Settings**, enter the agent URL (`http://127.0.0.1:8787`) and the printed token, then select **Save connection**. Use **Test connection** to confirm status and **Check for new backup** to sync. The token stays in `storage/web-connector.json`, outside the web root.

`npm.cmd` and `npx.cmd` are required on this Windows setup because `npm.ps1` is blocked by policy.

## Data behavior

- Imported sales, customer, product, supplier, and payment fields are source-derived and read-only in the CRM.
- CRM-owned workflow records (dispatches, reminders, follow-ups, expenses, notifications) are stored in the agent's `crm_records` table through `/crm` and are never overwritten by sync payloads.
- Settings shows exactly which company folder, source path, checksum, and local database are active. You can switch companies or rotate the token there without editing TOML files.
- Stable UUIDv5 IDs are derived from `{org_id}:{entity}:{source_id}` with a fixed namespace, so retries do not duplicate records.
- Payment reminders are derived from real invoice due dates and outstanding amounts. Completing or snoozing a reminder stores an override in the local CRM mirror.
- Purchases and returns have no real source data in this backup; those pages render truthful empty states.

## Configuration

Agent environment overrides:

```text
INNOVENTRY_BACKUP_ROOT
INNOVENTRY_COMPANY
CRM_MIRROR_ROOT
CRM_WORK_ROOT
CRM_DB_PATH
CRM_LOG_PATH
CRM_AGENT_HOST       # loopback only
CRM_AGENT_PORT
CRM_AGENT_TOKEN      # server-side secret
CRM_AGENT_TOKEN_FILE
```

Optional cloud push variables (not needed for the local app):

```text
SUPABASE_URL
SUPABASE_SERVICE_ROLE_KEY
CRM_ORG_ID
SUPABASE_ENABLED
SUPABASE_BATCH_SIZE
```

Web connector variables (normally written by Settings):

```text
CRM_AGENT_URL
CRM_AGENT_TOKEN      # server-side only; never NEXT_PUBLIC_
CRM_CONNECTOR_CONFIG
```

Do not commit keys. The connector URL is validated to loopback hosts only.

## Documentation

- [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) — scope, decisions, and remaining work
- [INNOVENTRY_BACKUP_ANALYSIS.md](INNOVENTRY_BACKUP_ANALYSIS.md) — verified backup and schema mapping notes
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) — local setup, verification, and smoke checks
- [docs/PHASES.md](docs/PHASES.md) — phase status and acceptance criteria
- [docs/source_schema.json](docs/source_schema.json) — parsed source inventory

## Known limitations

- Purchase and return source data is absent; those pages remain empty rather than showing invented records.
- `INV_STOCK_DETAIL_LINE` produces negative net stock movements for some products; opening-stock reconciliation is required before stock figures are authoritative.
- Two source invoices have payment/received mismatches requiring business review.
- The Supabase push path is implemented but has not been exercised against a live project.
- Watchdog is optional; the agent falls back to periodic polling if it is not installed.

## Data safety

- Backup discovery and parsing are read-only against `C:\Innoventry`.
- ZIP entries are CRC-tested; archive and inner dump SHA-256 values are recorded in the mirror manifest.
- Only a known, flat `backup.h2.sql` entry is extracted; the SQL is parsed as text, never executed.
- The HTTP service binds only to loopback and requires a bearer token held server-side by the web app.
- Deterministic UUIDv5 IDs make retries idempotent. The UUID namespace is fixed and must not be changed.
- Source payloads and CRM-owned records are stored separately, so a later sync cannot overwrite local workflow edits.
