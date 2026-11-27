import Link from "next/link";
import { ArrowRight, Boxes, CheckCircle2, DatabaseZap, Lock, ShieldCheck } from "lucide-react";
import { buttonClasses } from "@/components/ui/primitives";
import { isDemoMode } from "@/lib/supabase/server";
import { LoginForm } from "./login-form";

export const metadata = { title: "Sign in" };

const highlights = [
  { icon: ShieldCheck, text: "Innoventry backups stay read-only — the original database is never touched." },
  { icon: DatabaseZap, text: "Verified copies, checksummed imports and a complete sync history." },
  { icon: Lock, text: "Role-based access for owners, accountants, sales and dispatch teams." },
];

export default async function LoginPage() {
  const demo = isDemoMode();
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
            Sales, receivables, dispatch, parcels and purchasing — built on top of your existing
            Innoventry billing, without ever writing back to it.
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
        <div className="relative grid max-w-md grid-cols-3 gap-3">
          {[
            { value: "856", label: "Invoices imported" },
            { value: "226", label: "Customer ledgers" },
            { value: "100%", label: "Source integrity" },
          ].map((stat) => (
            <div key={stat.label} className="rounded-xl bg-white/[0.04] p-3 ring-1 ring-inset ring-white/[0.07]">
              <p className="text-lg font-semibold text-white">{stat.value}</p>
              <p className="mt-0.5 text-[10px] leading-tight text-white/40">{stat.label}</p>
            </div>
          ))}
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
          <h2 className="text-xl font-semibold tracking-tight text-ink-900">
            {demo ? "Explore the demo workspace" : "Welcome back"}
          </h2>
          <p className="mt-1 text-sm text-ink-500">
            {demo
              ? "Supabase is not configured, so the app is running on anonymised sample data."
              : "Sign in with the account your administrator created."}
          </p>

          {demo ? (
            <div className="mt-6 space-y-4">
              <div className="rounded-xl border border-brand-200 bg-brand-50 p-4">
                <div className="flex items-center gap-2 text-xs font-semibold text-brand-800">
                  <CheckCircle2 className="h-4 w-4" /> Demo mode is active
                </div>
                <p className="mt-1.5 text-[11px] leading-relaxed text-brand-700">
                  Browse real-shaped data: 226 customers, 856 invoices, dispatch, receivables and reports.
                  Changes are disabled.
                </p>
              </div>
              <Link href="/dashboard" className={buttonClasses("primary", "lg", "w-full")}>
                Open demo dashboard <ArrowRight className="h-4 w-4" />
              </Link>
              <p className="text-center text-[11px] text-ink-400">
                Set <code className="rounded bg-ink-100 px-1 py-0.5 font-mono text-[10px]">NEXT_PUBLIC_SUPABASE_URL</code>{" "}
                to connect a live workspace.
              </p>
            </div>
          ) : (
            <div className="mt-6">
              <LoginForm />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
