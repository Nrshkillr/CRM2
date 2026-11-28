import Link from "next/link";
import { ArrowRight, Boxes, DatabaseZap, Lock, ShieldCheck } from "lucide-react";
import { buttonClasses } from "@/components/ui/primitives";

export const metadata = { title: "Workspace" };

const highlights = [
  { icon: ShieldCheck, text: "Innoventry backups stay read-only — the original database is never touched." },
  { icon: DatabaseZap, text: "Verified copies, checksummed imports and a complete sync history." },
  { icon: Lock, text: "The connector token stays on this Windows PC, outside the web folder." },
];

export default function LoginPage() {
  return (
    <div className="grid min-h-screen lg:grid-cols-[1.05fr_1fr]">
      <div className="relative hidden flex-col justify-between overflow-hidden bg-ink-950 p-10 lg:flex">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_15%,rgba(47,132,120,0.28),transparent_45%),radial-gradient(circle_at_85%_80%,rgba(31,106,96,0.22),transparent_40%)]" />
        <div className="relative">
          <div className="flex items-center gap-2.5">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-500/15 ring-1 ring-inset ring-brand-400/30">
              <Boxes className="h-5 w-5 text-brand-300" />
            </span>
            <div>
              <p className="text-base font-semibold tracking-tight text-white">Tradebook</p>
              <p className="text-[10px] font-medium uppercase tracking-[0.18em] text-white/35">Wholesale CRM</p>
            </div>
          </div>
          <h1 className="mt-16 max-w-md text-3xl font-semibold leading-[1.15] tracking-tight text-white">
            Run the whole wholesale business from one clean ledger.
          </h1>
          <p className="mt-4 max-w-md text-sm leading-relaxed text-white/50">
            Sales, receivables, dispatch and reports — built on your existing Innoventry billing, without ever
            writing back to it.
          </p>
          <ul className="mt-10 space-y-4">
            {highlights.map((item) => (
              <li key={item.text} className="flex items-start gap-3">
                <item.icon className="mt-0.5 h-4 w-4 shrink-0 text-brand-300" strokeWidth={1.9} />
                <span className="max-w-sm text-[13px] leading-relaxed text-white/60">{item.text}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="flex items-center justify-center bg-[#f4f6f8] px-5 py-12">
        <div className="w-full max-w-sm">
          <div className="mb-8 lg:hidden">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-700">
              <Boxes className="h-5 w-5 text-white" />
            </span>
            <p className="mt-3 text-lg font-semibold text-ink-900">Tradebook</p>
          </div>
          <h2 className="text-xl font-semibold tracking-tight text-ink-900">Local production workspace</h2>
          <p className="mt-1 text-sm text-ink-500">
            This CRM runs on this Windows PC and reads Innoventry through the local connector.
          </p>
          <div className="mt-6 space-y-3">
            <Link href="/dashboard" className={buttonClasses("primary", "lg", "w-full")}>
              Open dashboard <ArrowRight className="h-4 w-4" />
            </Link>
            <Link href="/settings" className={buttonClasses("secondary", "lg", "w-full")}>
              Connection settings
            </Link>
            <p className="text-center text-[11px] leading-relaxed text-ink-400">
              Start “CRM: Agent serve (Settings connector)” in VS Code, then save the token shown in its terminal.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
