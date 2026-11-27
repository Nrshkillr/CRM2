import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  ArrowUpRight,
  BellRing,
  CalendarClock,
  CircleDollarSign,
  Clock3,
  Package,
  ReceiptText,
  ShieldCheck,
  Truck,
  Users,
  Wallet,
} from "lucide-react";
import { AgeingDonut, BarList, TrendChart } from "@/components/charts";
import {
  Badge,
  ButtonLink,
  Card,
  CardHeader,
  EmptyState,
  PageHeader,
  Progress,
  StatCard,
  TableShell,
  tdClass,
  thClass,
} from "@/components/ui/primitives";
import { StatusBadge } from "@/components/ui/status-badge";
import { getDashboard } from "@/lib/data";
import { getSessionUser, demoMode } from "@/lib/auth";
import {
  formatCompactMoney,
  formatDate,
  formatDateTime,
  formatMoney,
  formatNumber,
  percentChange,
  titleCase,
} from "@/lib/format";
import { cn } from "@/lib/utils";

export const metadata = { title: "Dashboard" };

export default async function DashboardPage() {
  const [user, data] = await Promise.all([getSessionUser(), getDashboard()]);
  const { kpis } = data;
  const delta = percentChange(kpis.monthSales, kpis.previousMonthSales);
  const collectionRate = kpis.monthSales > 0 ? (kpis.monthCollected / kpis.monthSales) * 100 : 0;
  const dispatchTotal =
    data.dispatchSummary.notPacked +
    data.dispatchSummary.packed +
    data.dispatchSummary.inTransit +
    data.dispatchSummary.delivered +
    data.dispatchSummary.failed;

  return (
    <div>
      <PageHeader
        eyebrow="Overview"
        title={`Welcome back, ${user.fullName.split(" ")[0]}`}
        description="A live picture of sales, money owed and dispatch across the business."
        actions={
          <>
            <ButtonLink href="/reports" variant="secondary" size="md">
              <ArrowUpRight className="h-4 w-4" /> View reports
            </ButtonLink>
            <ButtonLink href="/sales" variant="primary" size="md">
              <ReceiptText className="h-4 w-4" /> Sales register
            </ButtonLink>
          </>
        }
      />

      {demoMode() ? (
        <div className="mb-5 flex flex-wrap items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span className="font-medium">Demo workspace.</span>
          <span className="text-amber-800">
            Numbers come from an anonymised snapshot of a verified Innoventry backup. Source data is never
            modified.
          </span>
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Sales this month"
          value={formatMoney(kpis.monthSales)}
          icon={CircleDollarSign}
          delta={{ value: delta }}
          hint={`${kpis.monthInvoices} invoices · vs ${formatCompactMoney(kpis.previousMonthSales)} last month`}
          href="/sales"
        />
        <StatCard
          label="Outstanding receivables"
          value={formatMoney(kpis.totalReceivables)}
          icon={Wallet}
          tone="warning"
          hint={`${formatMoney(kpis.overdueAmount)} overdue across ${kpis.overdueInvoices} invoices`}
          href="/credit"
        />
        <StatCard
          label="Collected this month"
          value={formatMoney(kpis.monthCollected)}
          icon={ShieldCheck}
          tone="success"
          hint={`${collectionRate.toFixed(0)}% of this month's sales`}
          href="/credit"
        />
        <StatCard
          label="Active customers"
          value={formatNumber(kpis.activeCustomers)}
          icon={Users}
          tone="info"
          hint={`${formatNumber(kpis.activeProducts)} products · ${kpis.lowStock} need reordering`}
          href="/customers"
        />
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader
            title="Sales & collections"
            description="Monthly invoiced value against payments received."
            action={
              <Link href="/reports" className="text-[11px] font-semibold text-brand-700 hover:text-brand-800">
                Full report →
              </Link>
            }
          />
          <div className="px-4 pb-4 pt-5">
            <TrendChart data={data.trend} />
          </div>
        </Card>

        <Card>
          <CardHeader
            title="Receivables ageing"
            description="Outstanding balances by days past due."
            action={
              <Link href="/credit" className="text-[11px] font-semibold text-brand-700 hover:text-brand-800">
                Collect →
              </Link>
            }
          />
          <div className="p-5">
            <AgeingDonut data={data.ageing} />
            <div className="mt-5 rounded-lg bg-rose-50/70 px-3 py-2.5 ring-1 ring-inset ring-rose-100">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-medium text-rose-800">Overdue</span>
                <span className="tabular font-semibold text-rose-900">{formatMoney(kpis.overdueAmount)}</span>
              </div>
              <div className="mt-2">
                <Progress
                  value={kpis.overdueAmount}
                  max={kpis.totalReceivables || 1}
                  tone="rose"
                />
              </div>
              <p className="mt-1.5 text-[10px] text-rose-700/80">
                {((kpis.overdueAmount / (kpis.totalReceivables || 1)) * 100).toFixed(0)}% of total receivables
              </p>
            </div>
          </div>
        </Card>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader
            title="Recent invoices"
            description="Latest sales bills imported from the source system."
            action={
              <Link href="/sales" className="text-[11px] font-semibold text-brand-700 hover:text-brand-800">
                View all →
              </Link>
            }
          />
          {data.recentInvoices.length === 0 ? (
            <EmptyState icon={ReceiptText} title="No invoices yet" description="Run a sync to import sales invoices." />
          ) : (
            <TableShell>
              <thead className="bg-ink-50/70">
                <tr>
                  <th className={thClass}>Invoice</th>
                  <th className={thClass}>Customer</th>
                  <th className={thClass}>Date</th>
                  <th className={cn(thClass, "text-right")}>Amount</th>
                  <th className={cn(thClass, "text-right")}>Balance</th>
                  <th className={thClass}>Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-100">
                {data.recentInvoices.map((invoice) => (
                  <tr key={invoice.id} className="group hover:bg-ink-50/60">
                    <td className={tdClass}>
                      <Link
                        href={`/sales/${invoice.id}`}
                        className="font-medium text-brand-700 hover:text-brand-800"
                      >
                        {invoice.invoiceNumber}
                      </Link>
                    </td>
                    <td className={tdClass}>
                      <span className="block max-w-[200px] truncate font-medium text-ink-800">
                        {invoice.customerName || "Walk-in"}
                      </span>
                      <span className="text-[11px] text-ink-400">{invoice.customerCity || "—"}</span>
                    </td>
                    <td className={cn(tdClass, "text-ink-500")}>{formatDate(invoice.invoiceDate)}</td>
                    <td className={cn(tdClass, "tabular text-right font-medium")}>
                      {formatMoney(invoice.totalAmount)}
                    </td>
                    <td className={cn(tdClass, "tabular text-right")}>
                      <span className={invoice.outstandingAmount > 0 ? "font-medium text-rose-600" : "text-ink-400"}>
                        {invoice.outstandingAmount > 0 ? formatMoney(invoice.outstandingAmount) : "—"}
                      </span>
                    </td>
                    <td className={tdClass}>
                      <StatusBadge status={invoice.paymentStatus} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </TableShell>
          )}
        </Card>

        <Card>
          <CardHeader
            title="Top customers"
            description="By lifetime invoiced value."
            action={
              <Link href="/customers?sort=sales" className="text-[11px] font-semibold text-brand-700 hover:text-brand-800">
                All →
              </Link>
            }
          />
          <div className="p-5">
            <BarList
              items={data.topCustomers.map((customer) => ({
                label: customer.name,
                value: customer.sales,
                hint: `${customer.invoices} invoices · ${formatCompactMoney(customer.outstanding)} outstanding`,
              }))}
              valueFormatter={formatCompactMoney}
            />
          </div>
        </Card>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader
            title="Follow-ups due"
            description={`${kpis.pendingReminders} reminders pending`}
            action={
              <Link href="/reminders" className="text-[11px] font-semibold text-brand-700 hover:text-brand-800">
                Open →
              </Link>
            }
          />
          {data.upcomingReminders.length === 0 ? (
            <EmptyState icon={BellRing} title="Nothing pending" description="You are all caught up." />
          ) : (
            <ul className="divide-y divide-ink-100">
              {data.upcomingReminders.map((reminder) => (
                <li key={reminder.id} className="flex gap-3 px-5 py-3.5">
                  <span
                    className={cn(
                      "mt-1.5 h-2 w-2 shrink-0 rounded-full",
                      reminder.priority === "urgent"
                        ? "bg-rose-500"
                        : reminder.priority === "high"
                          ? "bg-amber-500"
                          : "bg-brand-400",
                    )}
                  />
                  <div className="min-w-0">
                    <p className="truncate text-xs font-medium text-ink-800">{reminder.title}</p>
                    <p className="mt-0.5 flex items-center gap-1 text-[10px] text-ink-400">
                      <CalendarClock className="h-3 w-3" /> {formatDate(reminder.dueAt)} ·{" "}
                      {titleCase(reminder.type)}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <CardHeader
            title="Dispatch pipeline"
            description={`${dispatchTotal} orders in the dispatch book`}
            action={
              <Link href="/dispatches" className="text-[11px] font-semibold text-brand-700 hover:text-brand-800">
                Manage →
              </Link>
            }
          />
          <div className="p-5">
            <div className="flex h-2.5 overflow-hidden rounded-full bg-ink-100">
              {[
                { value: data.dispatchSummary.notPacked, color: "bg-ink-300" },
                { value: data.dispatchSummary.packed, color: "bg-sky-400" },
                { value: data.dispatchSummary.inTransit, color: "bg-amber-400" },
                { value: data.dispatchSummary.delivered, color: "bg-emerald-500" },
                { value: data.dispatchSummary.failed, color: "bg-rose-500" },
              ].map((segment, index) => (
                <div
                  key={index}
                  className={segment.color}
                  style={{ width: `${dispatchTotal ? (segment.value / dispatchTotal) * 100 : 0}%` }}
                />
              ))}
            </div>
            <dl className="mt-5 grid grid-cols-2 gap-3">
              {[
                { label: "Not packed", value: data.dispatchSummary.notPacked, tone: "text-ink-700" },
                { label: "Packed", value: data.dispatchSummary.packed, tone: "text-sky-700" },
                { label: "In transit", value: data.dispatchSummary.inTransit, tone: "text-amber-700" },
                { label: "Delivered", value: data.dispatchSummary.delivered, tone: "text-emerald-700" },
              ].map((item) => (
                <div key={item.label} className="rounded-lg bg-ink-50 px-3 py-2">
                  <dt className="text-[10px] text-ink-500">{item.label}</dt>
                  <dd className={cn("tabular text-lg font-semibold", item.tone)}>{item.value}</dd>
                </div>
              ))}
            </dl>
            <div className="mt-4 flex items-center gap-2 text-[11px] text-ink-500">
              <Truck className="h-3.5 w-3.5" />
              {data.dispatchSummary.failed} failed or returned shipments need attention.
            </div>
          </div>
        </Card>

        <Card>
          <CardHeader title="Source sync" description="Last verified Innoventry backup." />
          <div className="p-5">
            {data.sync ? (
              <>
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2 text-xs font-medium text-ink-800">
                    <ShieldCheck className="h-4 w-4 text-emerald-600" /> Backup verified
                  </span>
                  <StatusBadge status={data.sync.status === "success" ? "done" : data.sync.status} kind="reminder" />
                </div>
                <dl className="mt-4 space-y-2.5 text-[11px]">
                  <div className="flex justify-between gap-3">
                    <dt className="text-ink-500">Snapshot</dt>
                    <dd className="font-mono text-[10px] text-ink-700">{data.sync.folder}</dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-ink-500">Synced</dt>
                    <dd className="text-ink-700">{formatDateTime(data.sync.syncedAt)}</dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-ink-500">Checksum</dt>
                    <dd className="font-mono text-[10px] text-ink-700">{data.sync.checksum}</dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-ink-500">Records</dt>
                    <dd className="text-ink-700">
                      {formatNumber(data.sync.invoices)} invoices · {formatNumber(data.sync.customers)} customers
                    </dd>
                  </div>
                </dl>
                <Link
                  href="/settings"
                  className="mt-4 flex items-center gap-1 text-[11px] font-semibold text-brand-700 hover:text-brand-800"
                >
                  Sync settings <ArrowRight className="h-3 w-3" />
                </Link>
              </>
            ) : (
              <EmptyState icon={Clock3} title="No sync yet" description="Connect the agent to import a backup." />
            )}
          </div>
        </Card>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader
            title="Best-selling products"
            description="Ranked by invoiced revenue."
            action={
              <Link href="/products?sort=revenue" className="text-[11px] font-semibold text-brand-700 hover:text-brand-800">
                Catalogue →
              </Link>
            }
          />
          <div className="grid gap-5 p-5 sm:grid-cols-2">
            <BarList
              items={data.topProducts.slice(0, 5).map((product) => ({
                label: product.name,
                value: product.revenue,
                hint: `${formatNumber(product.quantity)} units · ${product.sku}`,
              }))}
              valueFormatter={formatCompactMoney}
            />
            <div className="rounded-lg border border-ink-100 bg-ink-50/60 p-4">
              <p className="flex items-center gap-1.5 text-[11px] font-semibold text-ink-700">
                <Package className="h-3.5 w-3.5 text-brand-600" /> Inventory watch
              </p>
              <p className="mt-2 text-2xl font-semibold tracking-tight text-ink-900">{kpis.lowStock}</p>
              <p className="text-[11px] text-ink-500">products at or below reorder level</p>
              <Link
                href="/products?status=low"
                className="mt-3 inline-flex items-center gap-1 text-[11px] font-semibold text-brand-700 hover:text-brand-800"
              >
                Review stock <ArrowRight className="h-3 w-3" />
              </Link>
            </div>
          </div>
        </Card>

        <Card>
          <CardHeader
            title="Recent payments"
            description="Money received against invoices."
            action={
              <Link href="/credit" className="text-[11px] font-semibold text-brand-700 hover:text-brand-800">
                Ledger →
              </Link>
            }
          />
          {data.recentPayments.length === 0 ? (
            <EmptyState icon={Wallet} title="No payments" description="Payments recorded in invoices appear here." />
          ) : (
            <ul className="divide-y divide-ink-100">
              {data.recentPayments.map((payment) => (
                <li key={payment.id} className="flex items-center justify-between gap-3 px-5 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-medium text-ink-800">{payment.customerName || "Customer"}</p>
                    <p className="mt-0.5 text-[10px] text-ink-400">
                      {payment.invoiceNumber} · {formatDate(payment.paymentDate)} · {payment.paymentMode}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="tabular text-xs font-semibold text-emerald-700">{formatMoney(payment.amount)}</p>
                    <Badge tone="success" className="mt-1">
                      received
                    </Badge>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
