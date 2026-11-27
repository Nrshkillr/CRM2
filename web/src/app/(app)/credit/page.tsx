import Link from "next/link";
import { AlertTriangle, BellRing, CheckCircle2, Clock3, Search, Wallet } from "lucide-react";
import {
  Badge,
  ButtonLink,
  Card,
  CardHeader,
  EmptyState,
  PageHeader,
  Progress,
  TableShell,
  inputClass,
  tdClass,
  thClass,
} from "@/components/ui/primitives";
import { Pagination } from "@/components/ui/pagination";
import { AgeingDonut } from "@/components/charts";
import { StatusBadge } from "@/components/ui/status-badge";
import { getDashboard, getReceivableInvoices } from "@/lib/data";
import { formatDate, formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";

export const metadata = { title: "Credit & collections" };

const BUCKETS = [
  { key: "all", label: "All balances" },
  { key: "current", label: "Current" },
  { key: "1-30", label: "1–30 days" },
  { key: "31-60", label: "31–60 days" },
  { key: "61-90", label: "61–90 days" },
  { key: "90+", label: "90+ days" },
];

export default async function CreditPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; bucket?: string; page?: string }>;
}) {
  const params = await searchParams;
  const page = Number(params.page ?? 1) || 1;
  const [dashboard, result] = await Promise.all([
    getDashboard(),
    getReceivableInvoices({ q: params.q, bucket: params.bucket, page, pageSize: 20 }),
  ]);
  const { kpis, ageing } = dashboard;
  const collectionRate = kpis.totalReceivables > 0 ? 1 - kpis.overdueAmount / kpis.totalReceivables : 1;

  return (
    <div>
      <PageHeader
        eyebrow="Collections"
        title="Credit & collections"
        description="Every rupee owed, aged by due date. Send reminders, prioritise overdue accounts and keep the ledger clean."
        actions={
          <>
            <ButtonLink href="/reminders" variant="secondary">
              <BellRing className="h-4 w-4" /> Reminder queue
            </ButtonLink>
            <ButtonLink href="/sales?status=unpaid" variant="primary">
              <Wallet className="h-4 w-4" /> Unpaid invoices
            </ButtonLink>
          </>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: "Total receivables", value: formatMoney(kpis.totalReceivables), icon: Wallet, tone: "text-ink-900" },
          { label: "Overdue amount", value: formatMoney(kpis.overdueAmount), icon: AlertTriangle, tone: "text-rose-600" },
          { label: "Overdue invoices", value: String(kpis.overdueInvoices), icon: Clock3, tone: "text-amber-600" },
          {
            label: "On-time share",
            value: `${(collectionRate * 100).toFixed(0)}%`,
            icon: CheckCircle2,
            tone: "text-emerald-700",
          },
        ].map((item) => (
          <Card key={item.label} className="flex items-center gap-3 p-4">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-ink-100 text-ink-500">
              <item.icon className="h-4 w-4" />
            </span>
            <div>
              <p className="text-[11px] text-ink-500">{item.label}</p>
              <p className={cn("tabular text-lg font-semibold", item.tone)}>{item.value}</p>
            </div>
          </Card>
        ))}
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Card>
          <CardHeader title="Ageing profile" description="Share of outstanding balance by age." />
          <div className="p-5">
            <AgeingDonut data={ageing} />
            <div className="mt-5 space-y-2">
              {ageing.map((bucket) => (
                <div key={bucket.bucket}>
                  <div className="flex justify-between text-[10px] text-ink-500">
                    <span>{bucket.bucket === "current" ? "Current" : `${bucket.bucket} days`}</span>
                    <span className="tabular">{bucket.invoices} invoices</span>
                  </div>
                  <Progress
                    value={bucket.amount}
                    max={kpis.totalReceivables || 1}
                    tone={bucket.bucket === "current" ? "emerald" : bucket.bucket === "90+" ? "rose" : "amber"}
                  />
                </div>
              ))}
            </div>
          </div>
        </Card>

        <Card className="xl:col-span-2">
          <CardHeader
            title="Collection priorities"
            description="Oldest balances first. Contact details are on the customer ledger."
            action={
              <Link href="/customers?status=overdue" className="text-[11px] font-semibold text-brand-700">
                Customer list →
              </Link>
            }
          />
          <div className="flex flex-wrap gap-1.5 border-b border-ink-100 px-4 py-3">
            {BUCKETS.map((bucket) => {
              const active = (params.bucket ?? "all") === bucket.key;
              const search = new URLSearchParams();
              if (params.q) search.set("q", params.q);
              if (bucket.key !== "all") search.set("bucket", bucket.key);
              return (
                <Link
                  key={bucket.key}
                  href={`/credit?${search.toString()}`}
                  className={cn(
                    "rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors",
                    active ? "bg-brand-700 text-white" : "bg-ink-100 text-ink-600 hover:bg-ink-200",
                  )}
                >
                  {bucket.label}
                </Link>
              );
            })}
          </div>
          <form className="flex gap-2 border-b border-ink-100 px-4 py-3" action="/credit">
            {params.bucket ? <input type="hidden" name="bucket" value={params.bucket} /> : null}
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
              <input
                name="q"
                defaultValue={params.q}
                placeholder="Search invoice or customer…"
                className={cn(inputClass, "pl-9")}
              />
            </div>
            <button type="submit" className="h-9 rounded-lg bg-ink-900 px-4 text-xs font-medium text-white hover:bg-ink-800">
              Search
            </button>
          </form>

          {result.items.length === 0 ? (
            <EmptyState icon={CheckCircle2} title="Nothing outstanding" description="No invoices match this filter." />
          ) : (
            <TableShell>
              <thead className="bg-ink-50/70">
                <tr>
                  <th className={thClass}>Invoice</th>
                  <th className={thClass}>Customer</th>
                  <th className={thClass}>Due</th>
                  <th className={cn(thClass, "text-right")}>Balance</th>
                  <th className={thClass}>Age</th>
                  <th className={thClass}>Status</th>
                  <th className={thClass} />
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-100">
                {result.items.map((invoice) => (
                  <tr key={invoice.id} className="hover:bg-ink-50/60">
                    <td className={tdClass}>
                      <Link href={`/sales/${invoice.id}`} className="text-xs font-semibold text-brand-700">
                        {invoice.invoiceNumber}
                      </Link>
                      <p className="text-[10px] text-ink-400">{formatDate(invoice.invoiceDate)}</p>
                    </td>
                    <td className={tdClass}>
                      <Link
                        href={invoice.customerId ? `/customers/${invoice.customerId}` : "/customers"}
                        className="block max-w-[180px] truncate text-xs font-medium text-ink-800 hover:text-brand-700"
                      >
                        {invoice.customerName}
                      </Link>
                      <p className="text-[10px] text-ink-400">{invoice.customerCity || "—"}</p>
                    </td>
                    <td className={cn(tdClass, "text-xs text-ink-500")}>{formatDate(invoice.dueDate)}</td>
                    <td className={cn(tdClass, "tabular text-right text-xs font-semibold text-rose-600")}>
                      {formatMoney(invoice.outstandingAmount)}
                    </td>
                    <td className={tdClass}>
                      {invoice.daysOverdue && invoice.daysOverdue > 0 ? (
                        <Badge tone={invoice.daysOverdue > 60 ? "danger" : "warning"}>{invoice.daysOverdue} days</Badge>
                      ) : (
                        <Badge tone="success">on time</Badge>
                      )}
                    </td>
                    <td className={tdClass}>
                      <StatusBadge status={invoice.paymentStatus} />
                    </td>
                    <td className={cn(tdClass, "text-right")}>
                      <Link
                        href={`/reminders?invoice=${invoice.id}`}
                        className="inline-flex items-center gap-1 text-[10px] font-semibold text-brand-700"
                      >
                        <BellRing className="h-3 w-3" /> Remind
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </TableShell>
          )}
          <Pagination
            page={result.page}
            pageCount={result.pageCount}
            total={result.total}
            pageSize={result.pageSize}
            basePath="/credit"
            params={params}
          />
        </Card>
      </div>
    </div>
  );
}
