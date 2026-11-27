import Link from "next/link";
import { CheckCircle2, Clock3, RotateCcw, Undo2, Wallet } from "lucide-react";
import {
  Badge,
  ButtonLink,
  Card,
  EmptyState,
  PageHeader,
  TableShell,
  tdClass,
  thClass,
} from "@/components/ui/primitives";
import { StatusBadge } from "@/components/ui/status-badge";
import { listReturns } from "@/lib/data";
import { formatDate, formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";

export const metadata = { title: "Returns" };

export default async function ReturnsPage() {
  const returns = await listReturns();
  const totalValue = returns.reduce((sum, entry) => sum + entry.totalAmount, 0);
  const refunded = returns.reduce((sum, entry) => sum + (entry.status === "refunded" ? entry.refundAmount : 0), 0);
  const pending = returns.filter((entry) => entry.status === "open").length;
  const approved = returns.filter((entry) => entry.status === "approved").length;

  return (
    <div>
      <PageHeader
        eyebrow="Operations"
        title="Sales returns"
        description="Credit notes raised against sales invoices, with refund status and reason tracking."
        actions={
          <ButtonLink href="/sales" variant="secondary">
            <RotateCcw className="h-4 w-4" /> Sales register
          </ButtonLink>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: "Returns", value: String(returns.length), icon: Undo2, tone: "text-ink-900" },
          { label: "Return value", value: formatMoney(totalValue), icon: Wallet, tone: "text-ink-900" },
          { label: "Pending approval", value: String(pending), icon: Clock3, tone: "text-amber-600" },
          { label: "Refunded", value: formatMoney(refunded), icon: CheckCircle2, tone: "text-emerald-700" },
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

      <Card className="mt-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ink-100 px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold text-ink-900">Return register</h2>
            <p className="mt-0.5 text-xs text-ink-500">
              {approved} approved · {pending} awaiting review · values are inclusive of tax.
            </p>
          </div>
          <Badge tone="brand">Imported · read-only</Badge>
        </div>

        {returns.length === 0 ? (
          <EmptyState
            icon={Undo2}
            title="No sales returns"
            description="Returns recorded in Innoventry will appear here after the next sync."
          />
        ) : (
          <TableShell>
            <thead className="bg-ink-50/70">
              <tr>
                <th className={thClass}>Return</th>
                <th className={thClass}>Date</th>
                <th className={thClass}>Invoice</th>
                <th className={thClass}>Customer</th>
                <th className={thClass}>Reason</th>
                <th className={cn(thClass, "text-right")}>Value</th>
                <th className={cn(thClass, "text-right")}>Refund</th>
                <th className={thClass}>Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ink-100">
              {returns.map((entry) => (
                <tr key={entry.id} className="hover:bg-ink-50/60">
                  <td className={tdClass}>
                    <p className="text-xs font-semibold text-ink-900">{entry.returnNumber}</p>
                  </td>
                  <td className={cn(tdClass, "text-xs text-ink-500")}>{formatDate(entry.returnDate)}</td>
                  <td className={tdClass}>
                    {entry.invoiceId ? (
                      <Link href={`/sales/${entry.invoiceId}`} className="text-xs font-medium text-brand-700 hover:text-brand-800">
                        {entry.invoiceNumber || "Open invoice"}
                      </Link>
                    ) : (
                      <span className="text-xs text-ink-500">{entry.invoiceNumber || "—"}</span>
                    )}
                  </td>
                  <td className={tdClass}>
                    {entry.customerId ? (
                      <Link
                        href={`/customers/${entry.customerId}`}
                        className="block max-w-[190px] truncate text-xs font-medium text-ink-800 hover:text-brand-700"
                      >
                        {entry.customerName}
                      </Link>
                    ) : (
                      <span className="text-xs text-ink-600">{entry.customerName || "Walk-in"}</span>
                    )}
                  </td>
                  <td className={cn(tdClass, "max-w-[200px] truncate text-xs text-ink-500")}>{entry.reason || "—"}</td>
                  <td className={cn(tdClass, "tabular text-right text-xs font-medium")}>{formatMoney(entry.totalAmount)}</td>
                  <td className={cn(tdClass, "tabular text-right text-xs text-emerald-700")}>
                    {entry.refundAmount ? formatMoney(entry.refundAmount) : "—"}
                  </td>
                  <td className={tdClass}>
                    <StatusBadge status={entry.status} kind="reminder" />
                  </td>
                </tr>
              ))}
            </tbody>
          </TableShell>
        )}
      </Card>

      <Card className="mt-4 p-5">
        <p className="text-xs font-semibold text-ink-800">How returns affect balances</p>
        <p className="mt-1.5 max-w-3xl text-[11px] leading-relaxed text-ink-500">
          A return reduces the customer&apos;s outstanding balance and appears in the ledger as a credit. Imported
          invoice totals are never edited — the return is stored as its own document with a link to the original
          invoice, so the audit trail stays intact.
        </p>
      </Card>
    </div>
  );
}
