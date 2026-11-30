import Link from "next/link";
import {
  Building2,
  CheckCircle2,
  Database,
  Fingerprint,
  HardDriveDownload,
  KeyRound,
  Lock,
  RefreshCw,
  ShieldCheck,
  Users,
} from "lucide-react";
import {
  Badge,
  Card,
  CardHeader,
  InfoRow,
  PageHeader,
  TableShell,
  tdClass,
  thClass,
} from "@/components/ui/primitives";
import { StatusBadge } from "@/components/ui/status-badge";
import { getSessionUser } from "@/lib/auth";
import { getSettings, listSyncHistory } from "@/lib/data";
import { can, roleLabel, type Permission } from "@/lib/permissions";
import type { OrgSettings, SessionUser, SyncEntry } from "@/lib/data/types";
import { agentHealthMessage, getAgentSource, getAgentStatus, type AgentSource } from "@/lib/agent/client";
import { maskToken, readConnectorConfig } from "@/lib/agent/config";
import { formatDate, formatDateTime, formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import { ConnectorPanel } from "./connector-panel";
import { SourcePanel } from "./source-panel";

export const metadata = { title: "Settings" };

const PERMISSIONS: { key: Permission; label: string }[] = [
  { key: "customers.write", label: "Customers" },
  { key: "payments.write", label: "Payments" },
  { key: "dispatch.write", label: "Dispatch" },
  { key: "purchases.write", label: "Purchases" },
  { key: "expenses.write", label: "Expenses" },
  { key: "reminders.write", label: "Reminders" },
  { key: "settings.write", label: "Settings" },
  { key: "team.write", label: "Team" },
];

const ROLES: SessionUser["role"][] = ["owner", "admin", "manager", "accountant", "sales", "dispatch", "viewer"];

export default async function SettingsPage() {
  const fallbackCompany: OrgSettings = {
    companyName: "Wholesale CRM",
    gstin: "",
    address: "",
    city: "",
    state: "",
    pincode: "",
    phone: "",
    email: "",
    booksFrom: "",
  };
  const [companyResult, syncResult, user, config, health, agentStatus, source] = await Promise.all([
    getSettings().catch(() => fallbackCompany),
    listSyncHistory().catch(() => [] as SyncEntry[]),
    getSessionUser(),
    readConnectorConfig(),
    agentHealthMessage(),
    getAgentStatus().catch(() => null),
    getAgentSource().catch(() => null as AgentSource | null),
  ]);
  const company = companyResult;
  const syncHistory = syncResult;
  const latest = syncHistory[0];
  const connected = health.ok;

  return (
    <div>
      <PageHeader
        eyebrow="Workspace"
        title="Settings"
        description="Connect the local inventory reader, review sync history and access controls."
        actions={
          <Badge tone={connected ? "success" : "warning"} dot>
            {connected ? "Live workspace" : "Connector offline"}
          </Badge>
        }
      />

      <ConnectorPanel
        url={config.url}
        tokenMasked={maskToken(config.token)}
        connected={connected}
        healthMessage={health.message}
        lastTestedAt={config.lastTestedAt ?? null}
        recordCount={agentStatus?.stats?.records ?? 0}
      />

      <div className="mt-4">
        <SourcePanel source={source} tokenMasked={maskToken(config.token)} connected={connected} />
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader
            title="Company profile"
            description="Imported from the source system and used on invoices and reports."
            action={
              <Badge tone="brand">
                <Building2 className="h-3 w-3" /> Source-derived
              </Badge>
            }
          />
          <div className="grid gap-x-8 gap-y-1 p-5 sm:grid-cols-2">
            <dl>
              <InfoRow label="Business name" value={company.companyName} />
              <InfoRow label="GSTIN" value={company.gstin} />
              <InfoRow label="Phone" value={company.phone} />
              <InfoRow label="Email" value={company.email} />
            </dl>
            <dl>
              <InfoRow label="Address" value={company.address} />
              <InfoRow label="City" value={company.city} />
              <InfoRow label="State" value={company.state} />
              <InfoRow label="Books from" value={formatDate(company.booksFrom)} />
            </dl>
          </div>
          <div className="border-t border-ink-100 px-5 py-3 text-[10px] text-ink-400">
            Company details are read-only in the CRM. Change them in Innoventry; the next verified sync updates this
            profile.
          </div>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader title="Your access" />
            <div className="space-y-3 p-5">
              <div className="flex items-center gap-3">
                <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
                  <KeyRound className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-xs font-semibold text-ink-800">{user.fullName}</p>
                  <p className="text-[10px] text-ink-400">{user.email}</p>
                </div>
              </div>
              <div className="flex items-center justify-between rounded-lg bg-ink-50 px-3 py-2">
                <span className="text-[11px] text-ink-500">Role</span>
                <Badge tone="brand">{roleLabel(user.role)}</Badge>
              </div>
              <div className="flex items-center justify-between rounded-lg bg-ink-50 px-3 py-2">
                <span className="text-[11px] text-ink-500">Workspace</span>
                <span className="text-[11px] font-medium text-ink-800">{user.orgName}</span>
              </div>
              <p className="text-[10px] leading-relaxed text-ink-400">
                Permissions are enforced by server actions. Imported source fields stay read-only; CRM-only notes
                and workflow fields remain yours.
              </p>
            </div>
          </Card>

          <Card>
            <CardHeader title="Data safety" />
            <ul className="space-y-2.5 p-5 text-[11px]">
              {[
                { icon: Lock, text: "Source database is never written to, moved or deleted." },
                { icon: Fingerprint, text: "Every backup is checksummed and verified before parsing." },
                { icon: HardDriveDownload, text: "Only verified copies are read; originals stay untouched." },
                { icon: ShieldCheck, text: "Imported invoice fields are protected by a database trigger." },
              ].map((item) => (
                <li key={item.text} className="flex items-start gap-2 text-ink-600">
                  <item.icon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                  <span className="leading-relaxed">{item.text}</span>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader
            title="Sync history"
            description="Verified Innoventry backups imported by the sync agent."
            action={
              <Link href="/dashboard" className="inline-flex items-center gap-1 text-[11px] font-semibold text-brand-700">
                <RefreshCw className="h-3 w-3" /> Status
              </Link>
            }
          />
          {syncHistory.length === 0 ? (
            <div className="px-5 py-10 text-center text-xs text-ink-500">
              No sync has run yet. Start the agent with <code className="rounded bg-ink-100 px-1">python -m innoventry_sync sync</code>.
            </div>
          ) : (
            <TableShell>
              <thead className="bg-ink-50/70">
                <tr>
                  <th className={thClass}>Snapshot</th>
                  <th className={thClass}>Status</th>
                  <th className={cn(thClass, "text-right")}>Customers</th>
                  <th className={cn(thClass, "text-right")}>Products</th>
                  <th className={cn(thClass, "text-right")}>Invoices</th>
                  <th className={cn(thClass, "text-right")}>Payments</th>
                  <th className={thClass}>Duration</th>
                  <th className={thClass}>Synced</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-100">
                {syncHistory.map((entry) => (
                  <tr key={entry.id} className="hover:bg-ink-50/60">
                    <td className={tdClass}>
                      <p className="font-mono text-[10px] text-ink-700">{entry.folder}</p>
                      <p className="text-[10px] text-ink-400">{entry.file}</p>
                    </td>
                    <td className={tdClass}>
                      <StatusBadge status={entry.status === "success" ? "done" : entry.status} kind="reminder" />
                    </td>
                    <td className={cn(tdClass, "tabular text-right text-xs")}>{formatNumber(entry.customers)}</td>
                    <td className={cn(tdClass, "tabular text-right text-xs")}>{formatNumber(entry.products)}</td>
                    <td className={cn(tdClass, "tabular text-right text-xs")}>{formatNumber(entry.invoices)}</td>
                    <td className={cn(tdClass, "tabular text-right text-xs")}>{formatNumber(entry.payments)}</td>
                    <td className={cn(tdClass, "text-xs text-ink-500")}>{entry.durationSeconds.toFixed(1)}s</td>
                    <td className={cn(tdClass, "text-xs text-ink-500")}>{formatDateTime(entry.syncedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </TableShell>
          )}
          {latest ? (
            <div className="flex flex-wrap items-center gap-2 border-t border-ink-100 px-5 py-3 text-[10px] text-ink-400">
              <Database className="h-3 w-3" /> Latest backup checksum
              <span className="font-mono text-ink-600">{latest.checksum}</span>
              <span className="ml-auto">Imported {formatDateTime(latest.syncedAt)}</span>
            </div>
          ) : null}
        </Card>

        <Card>
          <CardHeader title="Architecture" description="How data reaches the dashboard." />
          <ol className="space-y-3 p-5">
            {[
              "Detect a new backup folder",
              "Wait for file stability",
              "Verify ZIP + SHA-256",
              "Copy to isolated mirror",
              "Parse H2 dump (read-only)",
              "Map to CRM records",
              "Store in the local CRM mirror",
            ].map((step, index) => (
              <li key={step} className="flex items-start gap-2.5">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-50 text-[10px] font-semibold text-brand-700">
                  {index + 1}
                </span>
                <span className="text-[11px] leading-relaxed text-ink-600">{step}</span>
              </li>
            ))}
          </ol>
          <div className="border-t border-ink-100 px-5 py-3">
            <p className="flex items-center gap-1.5 text-[10px] text-emerald-700">
              <CheckCircle2 className="h-3 w-3" /> Original files are opened read-only and never modified.
            </p>
          </div>
        </Card>
      </div>

      <Card className="mt-4">
        <CardHeader
          title="Roles & permissions"
          description="Write access is limited by role. Everyone can read the records their workspace allows."
          action={<Users className="h-4 w-4 text-ink-400" />}
        />
        <TableShell>
          <thead className="bg-ink-50/70">
            <tr>
              <th className={thClass}>Role</th>
              {PERMISSIONS.map((permission) => (
                <th key={permission.key} className={cn(thClass, "text-center")}>
                  {permission.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-ink-100">
            {ROLES.map((role) => (
              <tr key={role} className={cn("hover:bg-ink-50/60", role === user.role && "bg-brand-50/40")}>
                <td className={tdClass}>
                  <span className="flex items-center gap-2 text-xs font-medium text-ink-800">
                    {roleLabel(role)}
                    {role === user.role ? <Badge tone="brand">You</Badge> : null}
                  </span>
                </td>
                {PERMISSIONS.map((permission) => (
                  <td key={permission.key} className={cn(tdClass, "text-center")}>
                    {can(role, permission.key) ? (
                      <CheckCircle2 className="mx-auto h-3.5 w-3.5 text-emerald-600" />
                    ) : (
                      <span className="text-ink-300">—</span>
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </TableShell>
      </Card>

      <Card className="mt-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-ink-800">Environment</p>
            <p className="mt-0.5 text-[11px] text-ink-500">
              Local Windows workspace. The CRM reads a verified SQLite mirror; the Innoventry database is never
              opened for writing.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Badge tone={connected ? "success" : "warning"}>{connected ? "local agent" : "offline"}</Badge>
            <Badge tone="neutral">Next.js</Badge>
            <Badge tone="neutral">SQLite mirror</Badge>
            <Badge tone="neutral">Read-only source</Badge>
          </div>
        </div>
      </Card>
    </div>
  );
}
