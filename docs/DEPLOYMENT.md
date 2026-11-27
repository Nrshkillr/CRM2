# Deployment and verification guide

This guide describes how to configure and verify the CRM. **No Supabase deployment, live sync, auth test, or RLS test has been performed in this environment** because credentials were not available. Docker is also unavailable.

## 1. Prerequisites

- Windows host with read access to `C:\Innoventry\backup`.
- Python 3 for the sync agent.
- Node.js/npm for the Next.js app. Use `npm.cmd` / `npx.cmd`; `npm.ps1` is blocked on this setup.
- A Supabase project only when moving out of demo mode.
- Optional: Watchdog for event-driven sync. Without it, the agent falls back to polling.

## 2. Repository checks before configuration

From the repository root:

```powershell
Get-FileHash -Algorithm SHA256 "storage\mirror\LIBERTY_ENTERPRISES_GST\2026-11-25_21_33_33\backup.sql.zip"
Get-Content "storage\mirror\LIBERTY_ENTERPRISES_GST\2026-11-25_21_33_33\manifest.json"
```

Expected archive hash:

```text
86c0cc700367a09ed56952dd91e6842064abce552b28a83054a8b8ef0610042a
```

Expected inner dump hash in the manifest:

```text
0745fa4cb68c7bcf6699282fc699a03c7074a40829dbd4a7bda822fc9f384d2d
```

Never point the agent's `mirror_root`, `work_root`, `db_path`, or `log_path` inside `C:\Innoventry`.

## 3. Web app without Supabase (demo mode)

```powershell
cd web
npm.cmd run typecheck
npm.cmd run build
npm.cmd run dev
```

Open `http://localhost:3000`. With no Supabase environment variables:

- `isDemoMode()` is true.
- The fixed demo date is `2026-11-26`.
- Names, phones, emails, and GSTINs are anonymized.
- Purchases and returns are synthetic.
- The app is effectively read-only for demonstration.

## 4. Supabase setup

### 4.1 Apply migrations in order

Using the Supabase SQL editor, paste and run each file in this exact order:

```text
supabase/migrations/0001_schema.sql
supabase/migrations/0002_rls.sql
supabase/migrations/0003_views.sql
```

`public.profiles` is the canonical auth-linked user table; `0003_views.sql` also exposes a `public.users` compatibility view with `security_invoker = true`, so the required `users` name is available without duplicating identity data.

Alternatively, with a linked project and a valid Supabase CLI configuration:

```powershell
cd web
npx.cmd supabase link --project-ref <PROJECT_REF>
npx.cmd supabase db push
```

Only the first method is confirmed to match the files currently in this repository. After migrations:

- RLS is enabled on org-scoped tables.
- Role policies for `owner`, `admin`, `manager`, `accountant`, `sales`, `dispatch`, and `viewer` are active.
- Sync/audit tables are readable by members but written by the service role.
- `guard_imported_invoice` prevents browser edits to imported invoice fields.
- CRM-only columns are never included in sync payloads.

### 4.2 Web environment

Create `web/.env.local` locally and keep it out of version control:

```dotenv
NEXT_PUBLIC_SUPABASE_URL=https://<project>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon-key>
NEXT_PUBLIC_DEMO_MODE=false

# Server-side only. Never prefix this with NEXT_PUBLIC_.
SUPABASE_SERVICE_ROLE_KEY=<service-role-key>
```

For Vercel, set the same variables in the project settings. The app is standard Next.js and is Vercel-ready, but no deployment was performed here.

Restart the dev server after changing environment variables. Confirm with `/api/health` that `mode` is `supabase` and `supabaseConfigured` is `true`.

### 4.3 Agent environment

Set these in the PowerShell session or the Windows service account that runs the agent:

```powershell
$env:SUPABASE_URL="https://<project>.supabase.co"
$env:SUPABASE_SERVICE_ROLE_KEY="<service-role-key>"
$env:CRM_ORG_ID="<organization-uuid>"
$env:SUPABASE_ENABLED="true"
$env:SUPABASE_BATCH_SIZE="400"
```

`CRM_ORG_ID` must be the UUID of the row created in `public.organizations`. The browser anon key is not used by the agent.

Defaults from `sync-agent/config/agent.toml`:

```text
backup_root      = C:/Innoventry/backup
company          = LIBERTY ENTERPRISES GST
mirror_root      = storage/mirror
work_root        = storage/work
db_path          = storage/agent.db
log_path         = storage/logs/sync.log
stability_seconds = 45
minimum_age_seconds = 30
require_zip_test = true
poll_seconds     = 30
```

To drain the 1,862 pending outbox rows after configuring credentials:

```powershell
$env:PYTHONPATH="sync-agent"
python -m innoventry_sync status
python -m innoventry_sync retry
```

For continuous operation:

```powershell
python -m innoventry_sync watch
```

## 5. Agent commands

Run from the repository root:

```powershell
$env:PYTHONPATH="sync-agent"

python -m innoventry_sync discover --json
python -m innoventry_sync status
python -m innoventry_sync sync --dry-run
python -m innoventry_sync sync --folder "2026-11-25_21_33_33"
python -m innoventry_sync sync --all --dry-run
python -m innoventry_sync retry
python -m innoventry_sync watch --once
python -m innoventry_sync watch
```

Notes:

- `discover` only lists candidates and problems.
- `sync --dry-run` verifies, mirrors, parses, and reports counts/totals but does not write CRM records.
- A repeated archive checksum returns `duplicate`; use `--force` only for an intentional re-import.
- Use `--skip-wait` only for local testing, never in production.
- Failed uploads remain in the outbox and are retried by `retry` or `watch`.

## 6. Smoke-test checklist

Run the web app locally, then check each representative route:

| Route | Expected result |
|---|---|
| `/` | Landing page loads |
| `/dashboard` | KPI cards, charts, and receivable summary render |
| `/customers` | Customer list and search/pagination render |
| `/customers/c-30` | Customer detail renders; use another ID from the list if demo data was regenerated |
| `/products` | Product catalogue renders |
| `/sales` | Invoice list renders |
| `/sales/inv-62` | Invoice detail with items/payments renders; use a current list ID if needed |
| `/dispatches` | Dispatch list renders |
| `/dispatches/d-inv-5909` | Dispatch detail renders; use a current list ID if needed |
| `/credit` | Credit/outstanding view renders |
| `/reports` | Reports render |
| `/reminders` | Reminders render |
| `/communications` | Communication log renders |
| `/expenses` | Expense list renders |
| `/purchases` | Synthetic demo purchases render; no real source purchase data exists |
| `/returns` | Synthetic demo returns render; no real source return data exists |
| `/suppliers` | Supplier list renders |
| `/settings` | Company/settings page renders |
| `/login`, `/onboarding` | Pages render; auth actions require live Supabase configuration |
| `/not-a-route` | Not-found page renders |

API checks:

```powershell
Invoke-RestMethod http://localhost:3000/api/health | ConvertTo-Json
```

Without Supabase env vars, expect `status: "ok"`, `mode: "demo"`, and `supabaseConfigured: false`.

```powershell
Invoke-WebRequest http://localhost:3000/api/export/sales -OutFile sales.csv
Get-Content sales.csv -TotalCount 3
```

Expect a UTF-8 BOM CSV with headers beginning `Invoice number,Invoice date,Due date,Customer,...`. The route supports `q`, `status`, `from`, and `to` query parameters.

In live mode, additionally verify:

- Unauthenticated access to an app route redirects to `/login`.
- A user without a profile is routed to `/onboarding`.
- Two different organizations cannot see each other's rows.
- A viewer cannot edit imported invoices.
- Editing notes/tags/dispatch fields does not get overwritten by a later sync.
- `source_snapshots` and `sync_history` contain the pushed snapshot.

## 7. Security and data-safety guidance

- Store keys in environment variables or a secret manager; never commit `.env.local` or `agent.toml` secrets.
- The service-role key must exist only on the agent and server actions/route handlers. Never expose it via `NEXT_PUBLIC_*`.
- The browser uses only the anon key and is constrained by RLS.
- Restrict filesystem permissions on `storage/agent.db`, logs, and the mirror.
- Run the agent under a dedicated Windows account with read access to backups and write access only to `storage/`.
- Use HTTPS for Supabase and Vercel; rotate keys if exposed.
- Keep audit logs; review failed sync runs and outbox errors.
- Never edit or delete files under `C:\Innoventry` from this pipeline.
- Do not change `UUID_NAMESPACE`; doing so orphans deterministic IDs.
- Treat the two payment/received mismatches and negative stock snapshots as business-review items, not automatic corrections.

## 8. Final verification commands

```powershell
# Repository root: source and agent
Get-FileHash -Algorithm SHA256 "storage\mirror\LIBERTY_ENTERPRISES_GST\2026-11-25_21_33_33\backup.sql.zip"
$env:PYTHONPATH="sync-agent"
python -m innoventry_sync discover --json
python -m innoventry_sync status
python -m unittest discover -s sync-agent/tests -v
python -m innoventry_sync sync --folder "2026-11-25_21_33_33" --dry-run

# Web
cd web
npm.cmd run typecheck
npm.cmd run build
npm.cmd run dev
```

Then complete the smoke-test table above and call `/api/health` and `/api/export/sales`. Cloud-specific checks remain pending until real Supabase credentials are provided.
