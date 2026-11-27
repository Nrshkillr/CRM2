import Link from "next/link";
import { ArrowUpRight, BarChart3, Download, ReceiptText, TrendingUp, Users, Wallet } from "lucide-react";
import { AgeingDonut, BarList, TrendChart } from "@/components/charts";
import {
  Badge,
  ButtonLink,
  Card,
  CardHeader,
  EmptyState,
  PageHeader,
  TableShell,
  tdClass,
  thClass,
} from "@/components/ui/primitives";
import { getReports } from "@/lib/data";
import { formatCompactMoney, formatMoney, formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";

export const metadata = { title: "Reports" };

export default async function ReportsPage() {
  const report = await getReports();
  const { totals, monthly } = report;
  const collectionRate = totals.sales > 0 ? (totals.collected / totals.sales) * 100 : 0;
  const recent = monthly.slice(-12);
  const previous = monthly.slice(-24, -12);
  const currentYearSales = recent.reduce((sum, point) => sum + point.sales, 0);
  const previousYearSales = previous.reduce((sum, point) => sum + point.sales, 0);
  const growth = previousYearSales > 0 ? ((currentYearSales - previousYearSales) / previousYearSales) * 100 : null;

  return (
    <div>
      <PageHeader
        eyebrow="Overview"
        title="Reports"
        description="Sales, collections, product mix and receivables — calculated from imported transactions."
        actions={
          <>
            <ButtonLink href="/api/export/sales" variant="secondary">
              <Download className="h-4 w-4" /> Sales CSV
            </ButtonLink>
            <ButtonLink href="/credit" variant="primary">
              <Wallet className="h-4 w-4" /> Collections
            </ButtonLink>
          </>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          {
            label: "Total invoiced",
            value: formatMoney(totals.sales),
            hint: `${formatNumber(totals.invoices)} invoices · avg ${formatMoney(totals.averageInvoice)}`,
            icon: ReceiptText,
            tone: "text-ink-900",
          },
          {
            label: "Collected",
            value: formatMoney(totals.collected),
            hint: `${collectionRate.toFixed(1)}% collection rate`,
            icon: Wallet,
            tone: "text-emerald-700",
          },
          {
            label: "Outstanding",
            value: formatMoney(totals.outstanding),
            hint: "Open receivable balance",
            icon: TrendingUp,
            tone: "text-rose-600",
          },
          {
            label: "Last 12 months",
            value: formatCompactMoney(currentYearSales),
            hint: growth == null ? "No prior period" : `${growth >= 0 ? "+" : ""}${growth.toFixed(1)}% vs previous 12 months`,
            icon: BarChart3,
            tone: "text-ink-900",
          },
        ].map((item) => (
          <Card key={item.label} className="p-4">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-[11px] text-ink-500">{item.label}</p>
                <p className={cn("tabular mt-1 text-lg font-semibold", item.tone)}>{item.value}</p>
              </div>
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-ink-100 text-ink-500">
                <item.icon className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-2 text-[10px] text-ink-400">{item.hint}</p>
          </Card>
        ))}
      </div>

      <Card className="mt-4">
        <CardHeader
          title="Sales & collections — last 24 months"
          description="Invoiced value against payments received, by month."
          action={<Badge tone="brand">Source: imported invoices</Badge>}
        />
        <div className="px-4 pb-4 pt-5">
          <TrendChart data={report.monthly} height={260} />
        </div>
      </Card>

      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Card>
          <CardHeader title="Receivables ageing" description="Outstanding balance by days past due." />
          <div className="p-5">
            <AgeingDonut data={report.ageing} />
          </div>
        </Card>

        <Card>
          <CardHeader
            title="Top customers"
            description="By lifetime invoiced value."
            action={
              <Link href="/customers?sort=sales" className="text-[11px] font-semibold text-brand-700">
                All →
              </Link>
            }
          />
          <div className="p-5">
            <BarList
              items={report.topCustomers.slice(0, 7).map((customer) => ({
                label: customer.name,
                value: customer.sales,
                hint: `${customer.invoices} invoices · ${formatCompactMoney(customer.outstanding)} outstanding`,
              }))}
              valueFormatter={formatCompactMoney}
            />
          </div>
        </Card>

        <Card>
          <CardHeader
            title="Top products"
            description="By invoiced revenue."
            action={
              <Link href="/products?sort=revenue" className="text-[11px] font-semibold text-brand-700">
                Catalogue →
              </Link>
            }
          />
          <div className="p-5">
            <BarList
              items={report.topProducts.slice(0, 7).map((product) => ({
                label: product.name,
                value: product.revenue,
                hint: `${formatNumber(product.quantity)} units · ${product.sku}`,
              }))}
              valueFormatter={formatCompactMoney}
              tone="sky"
            />
          </div>
        </Card>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader title="Category performance" description="Revenue and units sold by product category." />
          {report.categorySales.length === 0 ? (
            <EmptyState icon={BarChart3} title="No category data" description="Import invoices with product lines." />
          ) : (
            <TableShell>
              <thead className="bg-ink-50/70">
                <tr>
                  <th className={thClass}>Category</th>
                  <th className={cn(thClass, "text-right")}>Units</th>
                  <th className={cn(thClass, "text-right")}>Revenue</th>
                  <th className={cn(thClass, "text-right")}>Share</th>
                  <th className={thClass}>Contribution</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-100">
                {report.categorySales.slice(0, 12).map((category) => {
                  const share = totals.sales > 0 ? (category.revenue / totals.sales) * 100 : 0;
                  return (
                    <tr key={category.category} className="hover:bg-ink-50/60">
                      <td className={tdClass}>
                        <p className="text-xs font-medium text-ink-800">{category.category}</p>
                      </td>
                      <td className={cn(tdClass, "tabular text-right text-xs")}>{formatNumber(category.quantity)}</td>
                      <td className={cn(tdClass, "tabular text-right text-xs font-medium")}>{formatMoney(category.revenue)}</td>
                      <td className={cn(tdClass, "tabular text-right text-xs text-ink-500")}>{share.toFixed(1)}%</td>
                      <td className={tdClass}>
                        <div className="h-1.5 w-28 overflow-hidden rounded-full bg-ink-100">
                          <div className="h-full rounded-full bg-brand-500" style={{ width: `${Math.min(100, share)}%` }} />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </TableShell>
          )}
        </Card>

        <Card>
          <CardHeader title="Payment modes" description="How customers paid." />
          {report.paymentModes.length === 0 ? (
            <EmptyState icon={Wallet} title="No payments" description="Payment mode data will appear here." />
          ) : (
            <ul className="divide-y divide-ink-100">
              {report.paymentModes.map((mode) => (
                <li key={mode.mode} className="flex items-center justify-between gap-3 px-5 py-3">
                  <div>
                    <p className="text-xs font-medium text-ink-800">{mode.mode}</p>
                    <p className="text-[10px] text-ink-400">{formatNumber(mode.count)} receipts</p>
                  </div>
                  <div className="text-right">
                    <p className="tabular text-xs font-semibold text-ink-900">{formatMoney(mode.amount)}</p>
                    <p className="text-[10px] text-ink-400">
                      {totals.collected > 0 ? `${((mode.amount / totals.collected) * 100).toFixed(0)}%` : "—"}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: "Customers", value: formatNumber(totals.customers), icon: Users, href: "/customers" },
          { label: "Products", value: formatNumber(totals.products), icon: BarChart3, href: "/products" },
          { label: "Invoices", value: formatNumber(totals.invoices), icon: ReceiptText, href: "/sales" },
          { label: "Average invoice", value: formatMoney(totals.averageInvoice), icon: ArrowUpRight, href: "/sales" },
        ].map((item) => (
          <Link key={item.label} href={item.href}>
            <Card className="flex items-center gap-3 p-4 transition-shadow hover:shadow-md">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
                <item.icon className="h-4 w-4" />
              </span>
              <div>
                <p className="text-[11px] text-ink-500">{item.label}</p>
                <p className="tabular text-base font-semibold text-ink-900">{item.value}</p>
              </div>
            </Card>
          </Link>
        ))}
      </div>
    </div>
  );
}
