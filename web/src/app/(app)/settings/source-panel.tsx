"use client";

import { useActionState } from "react";
import { Database, FolderOpen, KeyRound, RefreshCw, Server, ShieldCheck } from "lucide-react";
import {
  Badge,
  Button,
  Card,
  CardHeader,
  InfoRow,
  inputClass,
  labelClass,
  selectClass,
} from "@/components/ui/primitives";
import {
  rotateTokenAction,
  switchSourceAction,
  type ConnectorActionState,
} from "@/lib/actions/connector";
import type { AgentSource } from "@/lib/agent/client";

const initialState: ConnectorActionState = { status: "idle", message: "" };

function Feedback({ state }: { state: ConnectorActionState }) {
  if (state.status === "idle") return null;
  return (
    <p
      className={`mt-2 text-[11px] leading-relaxed ${state.status === "error" ? "text-rose-700" : "text-emerald-700"}`}
      aria-live="polite"
    >
      {state.message}
    </p>
  );
}

export function SourcePanel({
  source,
  tokenMasked,
  connected,
}: {
  source: AgentSource | null;
  tokenMasked: string;
  connected: boolean;
}) {
  const [switchState, switchAction, switching] = useActionState(switchSourceAction, initialState);
  const [tokenState, tokenAction, rotating] = useActionState(rotateTokenAction, initialState);

  if (!source) {
    return (
      <Card>
        <CardHeader
          title="Connected source"
          description="Start the local agent to see which company database is connected."
          action={<Badge tone="warning" dot>Offline</Badge>}
        />
        <div className="px-5 pb-5 text-[11px] text-ink-500">
          Run <code className="rounded bg-ink-100 px-1">CRM: Agent serve (Settings connector)</code> in VS Code,
          then reload this page.
        </div>
      </Card>
    );
  }

  const latest = source.latestSnapshot;
  const companies = [...source.companies].sort((a, b) => a.name.localeCompare(b.name));

  return (
    <Card>
      <CardHeader
        title="Connected source"
        description="The exact company backup folder and local database feeding this CRM."
        action={
          <Badge tone={connected ? "success" : "warning"} dot>
            {connected ? source.company : "Agent offline"}
          </Badge>
        }
      />

      <div className="grid gap-x-8 gap-y-1 p-5 sm:grid-cols-2">
        <dl>
          <InfoRow label="Company" value={source.company} />
          <InfoRow label="Backup root" value={<span className="break-all font-mono text-[10px]">{source.backupRoot}</span>} />
          <InfoRow label="Token" value={<span className="font-mono text-[10px]">{tokenMasked}</span>} />
        </dl>
        <dl>
          <InfoRow label="Local database" value={<span className="break-all font-mono text-[10px]">{source.databasePath}</span>} />
          <InfoRow label="Mirror folder" value={<span className="break-all font-mono text-[10px]">{source.mirrorFolder}</span>} />
          <InfoRow label="Organization" value={<span className="font-mono text-[10px]">{source.organizationId || "—"}</span>} />
        </dl>
      </div>

      <div className="mx-5 rounded-xl border border-ink-200 bg-ink-50/60 p-4">
        <p className="flex items-center gap-1.5 text-xs font-semibold text-ink-800">
          <Database className="h-3.5 w-3.5 text-brand-700" /> Latest imported backup
        </p>
        {latest ? (
          <div className="mt-2 grid gap-1 text-[11px] text-ink-600 sm:grid-cols-2">
            <span><span className="text-ink-400">Snapshot: </span><span className="font-mono text-[10px]">{String(latest.id ?? "—")}</span></span>
            <span><span className="text-ink-400">Imported: </span>{latest.imported_at ? new Date(String(latest.imported_at)).toLocaleString("en-IN") : "—"}</span>
            <span className="sm:col-span-2 break-all"><span className="text-ink-400">Source: </span><span className="font-mono text-[10px]">{String(latest.source_path ?? "—")}</span></span>
            <span className="sm:col-span-2 break-all"><span className="text-ink-400">SHA-256: </span><span className="font-mono text-[10px]">{String(latest.archive_sha256 ?? "—")}</span></span>
          </div>
        ) : (
          <p className="mt-2 text-[11px] text-ink-500">
            No backup has been imported for this company yet. Select <strong>Check for new backup</strong> after switching.
          </p>
        )}
      </div>

      <div className="mt-4 border-t border-ink-100 px-5 pt-4">
        <p className="flex items-center gap-1.5 text-xs font-semibold text-ink-800">
          <FolderOpen className="h-3.5 w-3.5 text-brand-700" /> Switch company or backup location
        </p>
        <p className="mt-1 text-[11px] leading-relaxed text-ink-500">
          Each company gets its own local database, so records can never be mixed. Source folders are read only.
        </p>
        <form action={switchAction} className="mt-3 grid gap-3 sm:grid-cols-2">
          <div>
            <label className={labelClass} htmlFor="source-company">Company</label>
            <select id="source-company" name="company" defaultValue={source.company} className={selectClass} required>
              {companies.length === 0 && <option value={source.company}>{source.company}</option>}
              {companies.map((company) => (
                <option key={company.name} value={company.name}>
                  {company.name} ({company.backupCount} backups)
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelClass} htmlFor="source-root">Backup folder</label>
            <input id="source-root" name="backupRoot" defaultValue={source.backupRoot} className={inputClass} required />
          </div>
          <div className="sm:col-span-2 flex flex-wrap items-center gap-2">
            <Button type="submit" size="sm" disabled={switching || !connected}>
              <RefreshCw className="h-3.5 w-3.5" /> {switching ? "Switching…" : "Switch source"}
            </Button>
            <span className="text-[10px] text-ink-400">Then use Check for new backup to import.</span>
          </div>
          <div className="sm:col-span-2"><Feedback state={switchState} /></div>
        </form>
      </div>

      <div className="mt-4 border-t border-ink-100 px-5 pt-4">
        <p className="flex items-center gap-1.5 text-xs font-semibold text-ink-800">
          <ShieldCheck className="h-3.5 w-3.5 text-brand-700" /> Connector token
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <form action={tokenAction}>
            <Button type="submit" variant="secondary" size="sm" disabled={rotating || !connected}>
              <KeyRound className="h-3.5 w-3.5" /> {rotating ? "Rotating…" : "Generate new token"}
            </Button>
          </form>
          <span className="text-[10px] text-ink-400">
            Saved automatically in Settings. The agent must be running.
          </span>
        </div>
        <div className="mt-1"><Feedback state={tokenState} /></div>
      </div>

      <div className="flex items-center gap-1.5 border-t border-ink-100 px-5 py-3 text-[10px] text-ink-400">
        <Server className="h-3 w-3" /> Selection file: <span className="break-all font-mono">{source.activeSourcePath}</span>
      </div>
    </Card>
  );
}
