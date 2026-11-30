# Local deployment and verification guide

This is the production path for a single Windows PC. The web app reads a local SQLite mirror through a loopback-only agent. No cloud account is required.

## 1. Prerequisites

- Windows host with read access to `C:\Innoventry\backup`.
- Python 3 for the sync agent.
- Node.js/npm for the Next.js app. Use `npm.cmd` / `npx.cmd`; `npm.ps1` is blocked on this setup.
- Optional: Watchdog for event-driven sync. Without it, use the Settings sync action or periodic polling.

## 2. Verify the source and mirror

From the repository root:

```powershell
Get-FileHash -Algorithm SHA256 "storage\mirror\LIBERTY_ENTERPRISES_GST\2026-11-25_21_33_33\backup.sql.zip"
Get-Content "storage\mirror\LIBERTY_ENTERPRISES_GST\2026-11-25_21_33_33\manifest.json"
```

Expected source archive hash:

```text
86c0cc700367a09ed56952dd91e6842064abce552b28a83054a8b8ef0610042a
```

Expected inner dump hash in the manifest:

```text
0745fa4cb68c7bcf6699282fc699a03c7074a40829dbd4a7bda822fc9f384d2d
```

Never point `mirror_root`, `work_root`, `db_path`, `log_path`, or the token file inside `C:\Innoventry`.

## 3. Start the connector

From the repository root:

```powershell
$env:PYTHONPATH="sync-agent"
python -m innoventry_sync status
python -m innoventry_sync serve
```

Or run the VS Code task **CRM: Agent serve (Settings connector)**.

`serve` binds only to `127.0.0.1:8787`. On first run it prints a token and saves it to `storage/agent.token`. Keep that terminal open while using the CRM.

The agent exposes these token-protected endpoints:

| Endpoint | Purpose |
|---|---|
| `GET /health` | Connection test and source-safety status |
| `GET /status` | Snapshot and record counts |
| `GET /dataset` | Full local mirror used by the web app |
| `GET /source` | Active company, database path, and available companies |
| `GET /discover` | Backup candidates for the configured company |
| `POST /sync` | Trigger a verified backup check/import |
| `POST /retry` | Retry optional pending Supabase uploads |
| `POST /source` | Switch company/backup root and its local database |
| `POST /token/rotate` | Generate a new loopback token |
| `POST /crm` | Create/update/delete CRM-owned workflow records |

## 4. Start the web app and connect Settings

From `web/`:

```powershell
npm.cmd run typecheck
npm.cmd run build
npm.cmd run dev
```

Open `http://localhost:3000` and go to **Settings**:

1. Keep the URL `http://127.0.0.1:8787`.
2. Paste the token printed by the agent.
3. Select **Save connection**. The app tests the connection before saving.
4. Select **Test connection** to confirm status, or **Check for new backup** to sync.

Only loopback URLs are accepted. The real token is written server-side to `storage/web-connector.json`; the Settings page shows only a masked value. Never prefix the token with `NEXT_PUBLIC_`.

If Settings is configured before the agent is running, **Test connection** reports that the agent cannot be reached and tells you to start the connector task.

If you see `{"error":"unauthorized"}`, the web side used an old token. Copy the current token from the agent terminal or `storage/agent.token`, paste it into **Agent token**, and select **Save connection**. You can also close and restart the web server if its terminal still has an old `CRM_AGENT_TOKEN` environment variable.

## 4b. See and switch the connected company

Open **Settings → Connected source**. It shows:

- active company name
- backup root and exact company folder
- local SQLite database path
- mirror folder
- latest snapshot ID, source file, and SHA-256
- masked connector token

The company drop-down lists every company folder found under the backup root. Choosing one and selecting **Switch source** gives that company its own database. Then select **Check for new backup** to import it.

You can do the same from the command line:

```powershell
$env:PYTHONPATH="sync-agent"

python -m innoventry_sync companies
python -m innoventry_sync use --company "LIBERTY TOYS" --backup-root "C:\Innoventry\backup"
python -m innoventry_sync token
python -m innoventry_sync token --rotate
```

If the agent is already running, restart it after a CLI `use`/`token --rotate`, or perform the change in Settings so the running agent updates immediately.

## 5. Agent commands

Run from the repository root:

```powershell
$env:PYTHONPATH="sync-agent"

python -m innoventry_sync companies
python -m innoventry_sync use --company "LIBERTY ENTERPRISES GST"
python -m innoventry_sync token
python -m innoventry_sync discover --json
python -m innoventry_sync status
python -m innoventry_sync sync --dry-run
python -m innoventry_sync sync --folder "2026-11-25_21_33_33"
python -m innoventry_sync retry
python -m innoventry_sync serve
python -m innoventry_sync watch --once
python -m innoventry_sync watch
```

Notes:

- `discover` only lists candidates and problems.
- `sync --dry-run` verifies, mirrors, parses, and reports counts without writing CRM records.
- A repeated archive checksum returns `duplicate`; use `--force` only for an intentional re-import.
- Use `--skip-wait` only for local verification, never in production.
- Failed optional uploads remain in the outbox and are retried by `retry` or `watch`.

## 6. Smoke-test checklist

With the agent running and Settings connected, check each route:

| Route | Expected result |
|---|---|
| `/` | Landing page loads |
| `/dashboard` | KPIs and charts render from real invoices; no sample-data banner |
| `/customers` | Real customer list, search, and pagination render |
| `/customers/<id>` | Open the first row from the list; detail and ledger render |
| `/products` | Real product catalogue renders |
| `/sales` | Real invoice list renders |
| `/sales/<id>` | Open the first row from the list; items and payments render |
| `/credit` | Real outstanding invoices and ageing render |
| `/reports` | Reports render from imported records |
| `/reminders` | Reminders derived from real outstanding invoices render |
| `/communications` | Communication log renders; empty when none recorded |
| `/expenses` | Expense list renders; empty until an expense is added |
| `/purchases` | Truthful empty state; no real source purchase data exists |
| `/returns` | Truthful empty state; no real source return data exists |
| `/dispatches` | CRM-owned dispatch list renders; empty until dispatched |
| `/settings` | Connector status, company profile, and sync history render |
| `/login` | Local workspace page renders |
| `/not-a-route` | Not-found page renders |

API checks:

```powershell
Invoke-RestMethod http://localhost:3000/api/health | ConvertTo-Json
```

Expect `status: "ok"`, `mode: "local-agent"`, and `agentConnected: true`.

```powershell
Invoke-WebRequest http://localhost:3000/api/export/sales -OutFile sales.csv
Get-Content sales.csv -TotalCount 3
```

Expect a UTF-8 BOM CSV with headers beginning `Invoice number,Invoice date,Due date,Customer,...`. The route supports `q`, `status`, `from`, and `to` query parameters.

## 7. Security and data-safety guidance

- The agent must only bind to `127.0.0.1`, `localhost`, or `::1`; other hosts are rejected.
- Keep `storage/agent.token` and `storage/web-connector.json` on this PC and out of version control.
- Restrict filesystem permissions on `storage/agent.db`, logs, the mirror, and token files.
- Run the agent under an account with read access to backups and write access only to `storage/`.
- Never edit or delete files under `C:\Innoventry` from this pipeline.
- Do not change `UUID_NAMESPACE`; doing so orphans deterministic IDs.
- Treat the two payment/received mismatches and negative stock snapshots as business-review items, not automatic corrections.
- Purchases and returns stay empty until real source evidence exists; do not add placeholder data.

## 8. Optional Supabase enablement

The SQL migrations are retained for a future hosted deployment; they are not used by the local app.

1. Apply `supabase/migrations/0001_schema.sql`, `0002_rls.sql`, and `0003_views.sql` in order.
2. Set the optional agent variables described in `sync-agent/.env.example`.
3. Create the organization/profile referenced by `CRM_ORG_ID`, then run `python -m innoventry_sync retry` to drain the outbox.
4. Only then validate RLS, role policies, and cross-org isolation. No such validation has been performed here.

## 9. Final verification commands

```powershell
Get-FileHash -Algorithm SHA256 "storage\mirror\LIBERTY_ENTERPRISES_GST\2026-11-25_21_33_33\backup.sql.zip"
$env:PYTHONPATH="sync-agent"
python -m innoventry_sync discover --json
python -m innoventry_sync status
python -m unittest discover -s sync-agent/tests -v

cd web
npm.cmd run typecheck
npm.cmd run build
```

The source hash must remain unchanged after all commands.
