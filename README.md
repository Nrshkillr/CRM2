# Wholesale CRM — Innoventry read-only sync

This repository contains a wholesale CRM web app plus a Windows sync agent that imports sales data from **Innoventry desktop backups**. The design is strictly one-way: the agent reads copies of backup files and writes normalized records into a local SQLite cache and, when configured, Supabase. **Original Innoventry databases and backups are never modified, moved, deleted, or overwritten.**

## Current status

- A real backup for **LIBERTY ENTERPRISES GST** was discovered, verified, copied, parsed, and imported locally.
- The web app builds and runs in **read-only anonymized demo mode** when Supabase environment variables are absent.
- **No Supabase credentials were available**, so live cloud sync, authentication, RLS enforcement, and deployment were **not validated**. No deployment is claimed.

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

The pending outbox is expected: the agent was not given Supabase credentials, so no upload was attempted.

## Architecture

```text
Innoventry backup folder (read-only)
  -> backup detection
  -> stability wait
  -> ZIP CRC + SHA-256 + H2 header verification
  -> read-only copy into isolated mirror/work area
  -> dependency-free H2 SQL dump parser
  -> normalization and deterministic UUIDs
  -> SQLite snapshots / cache / changes / outbox
  -> Supabase PostgREST push (when configured)
  -> Next.js web dashboard
```

All parsing reads **copied files** under `storage/mirror` and `storage/work`. The source path `C:\Innoventry\backup\LIBERTY ENTERPRISES GST\2026-11-25_21_33_33\backup.sql.zip` is opened only for reading.

## Repository layout

| Path | Purpose |
|---|---|
| `sync-agent/innoventry_sync/` | Python backup detection, verification, parser, mapper, SQLite store, outbox pusher, watcher |
| `sync-agent/config/agent.toml` | Local agent settings; prefer environment variables for secrets |
| `web/src/app/` | Next.js App Router pages and API routes |
| `web/src/lib/data/` | Demo repository, Supabase repository, shared types |
| `web/src/data/demo.json` | Deterministic anonymized demo snapshot |
| `supabase/migrations/` | `0001_schema.sql`, `0002_rls.sql`, `0003_views.sql` — apply in order |
| `storage/` | Generated mirror, work files, SQLite cache, logs — do not edit by hand |
| `docs/source_schema.json` | Inventory of the parsed source dump: 316 tables, 48,638 rows, zero declared-count mismatches |

## Quick start (Windows)

From the repository root:

```powershell
$env:PYTHONPATH="sync-agent"
python -m innoventry_sync discover
python -m innoventry_sync status
python -m unittest discover -s sync-agent/tests -v
python -m innoventry_sync sync --dry-run
python -m innoventry_sync sync
python -m innoventry_sync retry
python -m innoventry_sync watch
```

From `web/`:

```powershell
npm.cmd run typecheck
npm.cmd run build
npm.cmd run dev
```

`npm.cmd` and `npx.cmd` are required on this Windows setup because `npm.ps1` is blocked by policy. The web app starts at `http://localhost:3000`.

## Web modes

- **Demo mode** (default when Supabase env vars are absent): fixed date `2026-11-26`; names, phones, emails, and GSTINs are anonymized. Purchases and returns shown here are synthetic because the source backup has no such data.
- **Live mode**: enabled when both `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` are set. Set `NEXT_PUBLIC_DEMO_MODE=false` to require live configuration. Live mode has not been exercised in this environment.

## Configuration

Agent secrets and overrides are environment variables:

```text
SUPABASE_URL
SUPABASE_SERVICE_ROLE_KEY
CRM_ORG_ID
SUPABASE_ENABLED
SUPABASE_BATCH_SIZE

INNOVENTRY_BACKUP_ROOT
INNOVENTRY_COMPANY
CRM_MIRROR_ROOT
CRM_WORK_ROOT
CRM_DB_PATH
CRM_LOG_PATH
```

Web variables:

```text
NEXT_PUBLIC_SUPABASE_URL
NEXT_PUBLIC_SUPABASE_ANON_KEY
NEXT_PUBLIC_DEMO_MODE
SUPABASE_SERVICE_ROLE_KEY   # server-only; never NEXT_PUBLIC_
```

Do not commit keys. The service-role key must remain on the agent/server only; the browser uses the anon key under RLS.

## Documentation

- [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) — scope, decisions, remaining work
- [INNOVENTRY_BACKUP_ANALYSIS.md](INNOVENTRY_BACKUP_ANALYSIS.md) — verified backup and schema mapping notes
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) — configuration, migrations, smoke tests, verification commands
- [docs/PHASES.md](docs/PHASES.md) — phase status and acceptance criteria
- [docs/source_schema.json](docs/source_schema.json) — parsed source inventory

## Known limitations

- No Supabase credentials: live cloud sync, auth, RLS, and deployment remain untested.
- Purchase and return source data is absent; demo purchases/returns are synthetic.
- `INV_STOCK_DETAIL_LINE` produces negative net stock movements for some products; opening-stock reconciliation is required before stock figures are authoritative.
- Two source invoices have payment/received mismatches requiring business review.
- Docker is unavailable in this environment.
- Watchdog is optional; the agent falls back to periodic polling if it is not installed.

## Data safety

- Backup discovery and parsing are read-only against `C:\Innoventry`.
- ZIP entries are CRC-tested; archive and inner dump SHA-256 values are recorded in the mirror manifest.
- Only a known, flat `backup.h2.sql` entry is extracted; the SQL is parsed as text, never executed.
- Deterministic UUIDv5 IDs make retries idempotent. The UUID namespace is fixed and must not be changed.
- Imported fields are protected by a database trigger; CRM-owned fields (notes, tags, dispatch, follow-ups) are never overwritten by sync payloads.
- RLS, role policies, and audit logging are defined in the migrations.
