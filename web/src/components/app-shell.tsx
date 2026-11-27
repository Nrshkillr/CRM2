"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  BellRing,
  Boxes,
  ChevronDown,
  LayoutDashboard,
  Menu,
  MessageSquare,
  Package,
  ReceiptText,
  RotateCcw,
  Settings,
  ShoppingCart,
  Sparkles,
  Truck,
  Users,
  Wallet,
  X,
  type LucideIcon,
} from "lucide-react";
import type { SessionUser } from "@/lib/data/types";
import { roleLabel } from "@/lib/permissions";
import { cn } from "@/lib/utils";
import { Avatar, Badge } from "@/components/ui/primitives";

type NavItem = { href: string; label: string; icon: LucideIcon; badge?: string };

const GROUPS: { label: string; items: NavItem[] }[] = [
  {
    label: "Overview",
    items: [
      { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
      { href: "/reports", label: "Reports", icon: BarChart3 },
    ],
  },
  {
    label: "Sales",
    items: [
      { href: "/customers", label: "Customers", icon: Users },
      { href: "/sales", label: "Sales & invoices", icon: ReceiptText },
      { href: "/credit", label: "Credit & collections", icon: Wallet },
      { href: "/reminders", label: "Reminders", icon: BellRing },
    ],
  },
  {
    label: "Operations",
    items: [
      { href: "/dispatches", label: "Dispatch & parcels", icon: Truck },
      { href: "/products", label: "Products", icon: Package },
      { href: "/returns", label: "Returns", icon: RotateCcw },
    ],
  },
  {
    label: "Purchasing",
    items: [
      { href: "/suppliers", label: "Suppliers", icon: Boxes },
      { href: "/purchases", label: "Purchases", icon: ShoppingCart },
    ],
  },
  {
    label: "Finance",
    items: [{ href: "/expenses", label: "Expenses", icon: Wallet }],
  },
  {
    label: "Workspace",
    items: [
      { href: "/communications", label: "Communications", icon: MessageSquare },
      { href: "/settings", label: "Settings", icon: Settings },
    ],
  },
];

function NavLinks({ pathname, onNavigate }: { pathname: string; onNavigate?: () => void }) {
  return (
    <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4 scrollbar-thin">
      {GROUPS.map((group) => (
        <div key={group.label}>
          <p className="mb-1.5 px-2.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-white/35">
            {group.label}
          </p>
          <ul className="space-y-0.5">
            {group.items.map((item) => {
              const active =
                pathname === item.href ||
                (item.href !== "/dashboard" && pathname.startsWith(`${item.href}/`));
              const Icon = item.icon;
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={onNavigate}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "group flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium transition-colors",
                      active
                        ? "bg-white/10 text-white shadow-[inset_0_0_0_1px_rgba(255,255,255,0.06)]"
                        : "text-white/60 hover:bg-white/[0.06] hover:text-white",
                    )}
                  >
                    <Icon
                      className={cn(
                        "h-[17px] w-[17px] shrink-0",
                        active ? "text-brand-300" : "text-white/40 group-hover:text-white/70",
                      )}
                      strokeWidth={1.9}
                    />
                    <span className="truncate">{item.label}</span>
                    {item.badge ? (
                      <span className="ml-auto rounded-full bg-brand-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-brand-200">
                        {item.badge}
                      </span>
                    ) : null}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function Brand() {
  return (
    <Link href="/dashboard" className="flex items-center gap-2.5 px-5 py-5">
      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-500/15 ring-1 ring-inset ring-brand-400/30">
        <Boxes className="h-5 w-5 text-brand-300" strokeWidth={2} />
      </span>
      <span>
        <span className="block text-[15px] font-semibold leading-tight tracking-tight text-white">Tradebook</span>
        <span className="block text-[10px] font-medium uppercase tracking-[0.18em] text-white/35">Wholesale CRM</span>
      </span>
    </Link>
  );
}

export function AppShell({
  user,
  demo,
  children,
}: {
  user: SessionUser;
  demo: boolean;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  return (
    <div className="min-h-screen lg:pl-[264px]">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[264px] flex-col bg-ink-950 lg:flex no-print">
        <Brand />
        <NavLinks pathname={pathname} />
        <div className="border-t border-white/10 p-3">
          <div className="rounded-xl bg-white/[0.04] p-3 ring-1 ring-inset ring-white/[0.06]">
            <div className="flex items-center gap-2">
              <Sparkles className="h-3.5 w-3.5 text-brand-300" />
              <p className="text-[11px] font-semibold text-white/80">
                {demo ? "Demo workspace" : "Connected workspace"}
              </p>
            </div>
            <p className="mt-1 text-[10px] leading-relaxed text-white/40">
              {demo
                ? "Sample data from a verified backup. Read-only in demo mode."
                : "Synced from Innoventry backups. Source data stays read-only."}
            </p>
            <Link href="/settings" className="mt-2 inline-block text-[10px] font-semibold text-brand-300 hover:text-brand-200">
              View sync settings →
            </Link>
          </div>
        </div>
      </aside>

      {/* Mobile drawer */}
      {open ? (
        <div className="fixed inset-0 z-50 lg:hidden no-print">
          <button
            type="button"
            aria-label="Close navigation"
            className="absolute inset-0 bg-ink-950/60 backdrop-blur-[2px]"
            onClick={() => setOpen(false)}
          />
          <aside className="absolute inset-y-0 left-0 flex w-[280px] flex-col bg-ink-950 shadow-2xl">
            <div className="flex items-center justify-between pr-3">
              <Brand />
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-lg p-2 text-white/60 hover:bg-white/10 hover:text-white"
                aria-label="Close menu"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <NavLinks pathname={pathname} onNavigate={() => setOpen(false)} />
          </aside>
        </div>
      ) : null}

      <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-ink-200 bg-white/85 px-4 backdrop-blur-md sm:px-6 no-print">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="rounded-lg p-2 text-ink-600 hover:bg-ink-100 lg:hidden"
          aria-label="Open menu"
        >
          <Menu className="h-5 w-5" />
        </button>
        <div className="hidden min-w-0 items-center gap-2 sm:flex">
          <span className="text-xs font-medium text-ink-500">{user.orgName}</span>
          <span className="text-ink-300">/</span>
          <span className="text-xs text-ink-400">FY 2026–27</span>
        </div>
        <div className="ml-auto flex items-center gap-2 sm:gap-3">
          {demo ? (
            <Badge tone="warning" dot className="hidden sm:inline-flex">
              Demo data
            </Badge>
          ) : (
            <Badge tone="success" dot className="hidden sm:inline-flex">
              Live
            </Badge>
          )}
          <Link
            href="/reminders"
            className="relative rounded-lg p-2 text-ink-500 hover:bg-ink-100 hover:text-ink-800"
            aria-label="Reminders"
          >
            <BellRing className="h-[18px] w-[18px]" />
            <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-rose-500 ring-2 ring-white" />
          </Link>
          <div className="hidden h-6 w-px bg-ink-200 sm:block" />
          <div className="flex items-center gap-2.5">
            <Avatar name={user.fullName} size="sm" />
            <div className="hidden leading-tight sm:block">
              <p className="text-xs font-semibold text-ink-800">{user.fullName}</p>
              <p className="text-[10px] text-ink-400">{roleLabel(user.role)}</p>
            </div>
            <ChevronDown className="hidden h-3.5 w-3.5 text-ink-400 sm:block" />
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8">{children}</main>
    </div>
  );
}
