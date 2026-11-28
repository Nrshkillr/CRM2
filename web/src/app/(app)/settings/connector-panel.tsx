"use client";

import { useActionState } from "react";
import { Cable, CheckCircle2, RefreshCw, ShieldCheck } from "lucide-react";
import {
  Badge,
  Button,
  Card,
  CardHeader,
  inputClass,
  labelClass,
} from "@/components/ui/primitives";
import {
  saveConnectorAction,
  syncNowAction,
  testConnectorAction,
  type ConnectorActionState,
} from "@/lib/actions/connector";

const initialState: ConnectorActionState = { status: "idle", message: "" };

function Feedback({ state }: { state: ConnectorActionState }) {
  if (state.status === "idle") return null;
  return (
    <p
      className={`mt-3 text-[11px] leading-relaxed ${state.status === "error" ? "text-rose-700" : "text-emerald-700"}`}
      aria-live="polite"
    >
      {state.message}
    </p>
  );
}

export function ConnectorPanel({
  url,
  tokenMasked,
  connected,
  healthMessage,
  lastTestedAt,
  recordCount,
}: {
  url: string;
  tokenMasked: string;
  connected: boolean;
  healthMessage: string;
  lastTestedAt: string | null;
  recordCount: number;
}) {
  const [saveState, saveAction, saving] = useActionState(saveConnectorAction, initialState);
  const [testState, testAction, testing] = useActionState(testConnectorAction, initialState);
  const [syncState, syncAction, syncing] = useActionState(syncNowAction, initialState);

  return (
    <Card>
      <CardHeader
        title="Inventory software connection"
        description="Connect this CRM to the local Innoventry reader. Source files are opened read-only."
        action={
          <Badge tone={connected ? "success" : "warning"} dot>
            {connected ? "Connected" : "Not connected"}
          </Badge>
        }
      />

      <div className="space-y-5 p-5">
        <div className="rounded-xl border border-ink-200 bg-ink-50/60 p-4">
          <div className="flex items-start gap-2.5">
            <Cable className="mt-0.5 h-4 w-4 shrink-0 text-brand-700" />
            <div className="min-w-0">
              <p className="text-xs font-semibold text-ink-800">{healthMessage}</p>
              <p className="mt-1 text-[11px] leading-relaxed text-ink-500">
                Endpoint <span className="font-mono text-[10px] text-ink-700">{url}</span>
                <span className="mx-2 text-ink-300">·</span>
                Token <span className="font-mono text-[10px] text-ink-700">{tokenMasked}</span>
                <span className="mx-2 text-ink-300">·</span>
                {recordCount.toLocaleString("en-IN")} imported records
              </p>
              <p className="mt-1 text-[10px] text-ink-400">
                {lastTestedAt ? `Last tested ${new Date(lastTestedAt).toLocaleString("en-IN")}` : "Connection not tested yet"}
              </p>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-brand-100 bg-brand-50/50 p-4">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-brand-900">
            <ShieldCheck className="h-3.5 w-3.5" /> Start the local connector
          </p>
          <ol className="mt-2 space-y-1.5 text-[11px] leading-relaxed text-brand-800">
            <li>1. In VS Code, run the task “CRM: Agent serve (Settings connector)”.</li>
            <li>2. Copy the token printed in its terminal.</li>
            <li>3. Paste it below and save. The token stays on this PC, outside the web folder.</li>
          </ol>
          <code className="mt-2 block rounded bg-white/70 px-2 py-1 font-mono text-[10px] text-brand-800">
            python -m innoventry_sync serve
          </code>
        </div>

        <form action={saveAction} className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className={labelClass} htmlFor="agent-url">
              Agent URL
            </label>
            <input id="agent-url" name="url" defaultValue={url} className={inputClass} required />
          </div>
          <div>
            <label className={labelClass} htmlFor="agent-token">
              Agent token
            </label>
            <input
              id="agent-token"
              name="token"
              type="password"
              autoComplete="off"
              placeholder={connected ? "Leave blank to keep current token" : "Paste token from agent terminal"}
              className={inputClass}
            />
          </div>
          <div className="sm:col-span-2 flex flex-wrap items-center gap-2">
            <Button type="submit" size="sm" disabled={saving}>
              {saving ? "Connecting…" : "Save connection"}
            </Button>
            <span className="text-[10px] text-ink-400">Only loopback URLs are accepted.</span>
          </div>
          <div className="sm:col-span-2"><Feedback state={saveState} /></div>
        </form>

        <div className="flex flex-wrap items-center gap-2 border-t border-ink-100 pt-4">
          <form action={testAction}>
            <Button type="submit" variant="secondary" size="sm" disabled={testing}>
              <CheckCircle2 className="h-3.5 w-3.5" /> {testing ? "Testing…" : "Test connection"}
            </Button>
          </form>
          <form action={syncAction}>
            <Button type="submit" variant="secondary" size="sm" disabled={syncing || !connected}>
              <RefreshCw className="h-3.5 w-3.5" /> {syncing ? "Syncing…" : "Check for new backup"}
            </Button>
          </form>
        </div>
        <div className="space-y-1">
          <Feedback state={testState} />
          <Feedback state={syncState} />
        </div>
      </div>
    </Card>
  );
}
