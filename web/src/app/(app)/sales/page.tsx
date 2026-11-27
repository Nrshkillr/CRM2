import Link from "next/link";
import { ArrowRight, Download, Plus, ReceiptText, Search } from "lucide-react";
import {
  Badge,
  ButtonLink,
  Card,
  EmptyState,
  PageHeader,
  TableShell,
  inputClass,
  selectClass,
  tdClass,
  thClass,
} from "@/components/ui/primitives";
import { Pagination } from "@/components/ui/pagination";
import { StatusBadge } from "@/components/ui/status-badge";
import { listInvoices } from "@/lib/data";
import { formatDate, formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";

export const metadata = { title: "Sales & invoices" };

export default async function SalesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; page?: string; status?: string; sort?: string; from?: string; to?: string }>;
}) {
  const params = await searchParams;
  const page = Number(params.page ?? 1) || 1;
  const result = await listInvoices({
    q: params.q,
    page,
    pageSize: 20,
    status: params.status,
    sort: params.sort,
    from: params.from,
    to: params.to,
  });
  const pageTotal = result.items.reduce((sum, invoice) => sum + invoice.totalAmount, 0);
  const pageOutstanding = result.items.reduce((sum, invoice) => sum + invoice.outstandingAmount, 0);
  const pageReceived = result.items.reduce((sum, invoice) => sum + invoice.receivedAmount, 0);

  const exportQuery = new URLSearchParams();
  if (params.q) exportQuery.set("q", params.q);
  if (params.status) exportQuery.set("status", params.status);
  if (params.from) exportQuery.set("from", params.from);
  if (params.to) exportQuery.set("to", params.to);

  return (
    <div>
      <PageHeader
        eyebrow="Sales"
        title="Sales & invoices"
        description="Imported billing history with live balances. Invoice fields are read-only; CRM notes are separate."
        actions={
          <>
            <ButtonLink href={`/api/export/sales?${exportQuery.toString()}`} variant="secondary">
              <Download className="h-4 w-4" /> Export CSV
            </ButtonLink>
            <ButtonLink href="/credit" variant="primary">
              <Plus className="h-4 w-4" /> Record payment
            </ButtonLink>
          </>
        }
      />

      <div className="mb-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: "Invoices", value: result.total.toLocaleString("en-IN"), tone: "text-ink-900" },
          { label: "Value on this page", value: formatMoney(pageTotal), tone: "text-ink-900" },
          { label: "Received on this page", value: formatMoney(pageReceived), tone: "text-emerald-700" },
          { label: "Balance on this page", value: formatMoney(pageOutstanding), tone: "text-rose-600" },
        ].map((item) => (
          <Card key={item.label} className="p-4">
            <p className="text-[11px] text-ink-500">{item.label}</p>
            <p className={cn("tabular mt-1 text-lg font-semibold", item.tone)}>{item.value}</p>
          </Card>
        ))}
      </div>

      <Card>
        <form className="flex flex-wrap items-end gap-2 border-b border-ink-100 px-4 py-3" action="/sales">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
            <input
              name="q"
              defaultValue={params.q}
              placeholder="Search invoice number or customer…"
              className={cn(inputClass, "pl-9")}
            />
          </div>
          <select name="status" defaultValue={params.status ?? ""} className={cn(selectClass, "w-auto min-w-[140px]")}>
            <option value="">All statuses</option>
            <option value="unpaid">Unpaid</option>
            <option value="partial">Partially paid</option>
            <option value="paid">Paid</option>
            <option value="overdue">Overdue</option>
            <option value="cancelled">Cancelled</option>
          </select>
          <div className="flex items-center gap-1.5">
            <input type="date" name="from" defaultValue={params.from} className={cn(inputClass, "w-[145px]")} aria-label="From date" />
            <span className="text-xs text-ink-400">to</span>
            <input type="date" name="to" defaultValue={params.to} className={cn(inputClass, "w-[145px]")} aria-label="To date" />
          </div>
          <select name="sort" defaultValue={params.sort ?? ""} className={cn(selectClass, "w-auto min-w-[140px]")}>
            <option value="">Newest first</option>
            <option value="amount">Highest value</option>
            <option value="outstanding">Highest balance</option>
          </select>
          <button type="submit" className="h-9 rounded-lg bg-ink-900 px-4 text-xs font-medium text-white hover:bg-ink-800">
            Filter
          </button>
        </form>

        {result.items.length === 0 ? (
          <EmptyState
            icon={ReceiptText}
            title="No invoices match"
            description="Clear the filters or run a sync to import newer sales."
            action={
              <Link href="/sales" className="text-xs font-semibold text-brand-700">
                Clear filters
              </Link>
            }
          />
        ) : (
          <TableShell>
            <thead className="bg-ink-50/70">
              <tr>
                <th className={thClass}>Invoice</th>
                <th className={thClass}>Customer</th>
                <th className={thClass}>Date</th>
                <th className={thClass}>Due</th>
                <th className={cn(thClass, "text-right")}>Total</th>
                <th className={cn(thClass, "text-right")}>Received</th>
                <th className={cn(thClass, "text-right")}>Balance</th>
                <th className={thClass}>Status</th>
                <th className={thClass} />
              </tr>
            </thead>
            <tbody className="divide-y divide-ink-100">
              {result.items.map((invoice) => (
                <tr key={invoice.id} className="hover:bg-ink-50/60">
                  <td className={tdClass}>
                    <Link href={`/sales/${invoice.id}`} className="text-xs font-semibold text-brand-700 hover:text-brand-800">
                      {invoice.invoiceNumber}
                    </Link>
                    {invoice.isCancelled ? (
                      <Badge tone="danger" className="ml-2">
                        cancelled
                      </Badge>
                    ) : null}
                  </td>
                  <td className={tdClass}>
                    <Link
                      href={invoice.customerId ? `/customers/${invoice.customerId}` : "/customers"}
                      className="block max-w-[200px] truncate text-xs font-medium text-ink-800 hover:text-brand-700"
                    >
                      {invoice.customerName || "Walk-in / Cash"}
                    </Link>
                    <span className="text-[10px] text-ink-400">{invoice.customerCity || "—"}</span>
                  </td>
                  <td className={cn(tdClass, "text-xs text-ink-500")}>{formatDate(invoice.invoiceDate)}</td>
                  <td className={cn(tdClass, "text-xs")}>
                    <span className={invoice.daysOverdue && invoice.outstandingAmount > 0 ? "font-medium text-rose-600" : "text-ink-500"}>
                      {formatDate(invoice.dueDate)}
                    </span>
                    {invoice.daysOverdue && invoice.outstandingAmount > 0 ? (
                      <span className="block text-[10px] text-rose-500">{invoice.daysOverdue}d overdue</span>
                    ) : null}
                  </td>
                  <td className={cn(tdClass, "tabular text-right text-xs font-medium")}>{formatMoney(invoice.totalAmount)}</td>
                  <td className={cn(tdClass, "tabular text-right text-xs text-emerald-700")}>
                    {formatMoney(invoice.receivedAmount)}
                  </td>
                  <td className={cn(tdClass, "tabular text-right text-xs")}>
                    {invoice.outstandingAmount > 0 ? (
                      <span className="font-semibold text-rose-600">{formatMoney(invoice.outstandingAmount)}</span>
                    ) : (
                      <span className="text-ink-400">—</span>
                    )}
                  </td>
                  <td className={tdClass}>
                    <StatusBadge status={invoice.paymentStatus} />
                  </td>
                  <td className={cn(tdClass, "text-right")}>
                    <Link href={`/sales/${invoice.id}`} className="inline-flex text-ink-400 hover:text-brand-700">
                      <ArrowRight className="h-3.5 w-3.5" />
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
          basePath="/sales"
          params={params}
        />
      </Card>
    </div>
  );
}
