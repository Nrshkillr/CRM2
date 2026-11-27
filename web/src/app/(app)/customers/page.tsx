import Link from "next/link";
import { ArrowRight, Phone, Plus, Search, Users, Wallet } from "lucide-react";
import {
  Avatar,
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
import { listCustomers } from "@/lib/data";
import { formatDate, formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";

export const metadata = { title: "Customers" };

export default async function CustomersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; page?: string; status?: string; sort?: string }>;
}) {
  const params = await searchParams;
  const page = Number(params.page ?? 1) || 1;
  const result = await listCustomers({
    q: params.q,
    page,
    pageSize: 20,
    status: params.status,
    sort: params.sort,
  });
  const totalOutstanding = result.items.reduce((sum, customer) => sum + customer.stats.outstanding, 0);

  return (
    <div>
      <PageHeader
        eyebrow="Sales"
        title="Customers"
        description="Every sundry debtor ledger imported from Innoventry, with live balances and contact details."
        actions={
          <>
            <ButtonLink href="/credit" variant="secondary">
              <Wallet className="h-4 w-4" /> Receivables
            </ButtonLink>
            <ButtonLink href="/reminders" variant="primary">
              <Plus className="h-4 w-4" /> New follow-up
            </ButtonLink>
          </>
        }
      />

      <div className="mb-4 grid gap-4 sm:grid-cols-3">
        <Card className="p-4">
          <p className="text-[11px] text-ink-500">Customer ledgers</p>
          <p className="tabular mt-1 text-xl font-semibold text-ink-900">{result.total}</p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] text-ink-500">Outstanding on this page</p>
          <p className="tabular mt-1 text-xl font-semibold text-rose-600">{formatMoney(totalOutstanding)}</p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] text-ink-500">Average balance</p>
          <p className="tabular mt-1 text-xl font-semibold text-ink-900">
            {formatMoney(result.items.length ? totalOutstanding / result.items.length : 0)}
          </p>
        </Card>
      </div>

      <Card>
        <form className="flex flex-wrap items-end gap-2 border-b border-ink-100 px-4 py-3" action="/customers">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
            <input
              name="q"
              defaultValue={params.q}
              placeholder="Search name, mobile, GSTIN or city…"
              className={cn(inputClass, "pl-9")}
            />
          </div>
          <select name="status" defaultValue={params.status ?? ""} className={cn(selectClass, "w-auto min-w-[150px]")}>
            <option value="">All customers</option>
            <option value="outstanding">With balance</option>
            <option value="overdue">Overdue</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
          <select name="sort" defaultValue={params.sort ?? ""} className={cn(selectClass, "w-auto min-w-[150px]")}>
            <option value="">Name (A–Z)</option>
            <option value="sales">Highest sales</option>
            <option value="outstanding">Highest balance</option>
            <option value="recent">Recently invoiced</option>
          </select>
          <button type="submit" className="h-9 rounded-lg bg-ink-900 px-4 text-xs font-medium text-white hover:bg-ink-800">
            Apply
          </button>
        </form>

        {result.items.length === 0 ? (
          <EmptyState
            icon={Users}
            title="No customers match"
            description="Try a different search term or clear the filters."
            action={
              <Link href="/customers" className="text-xs font-semibold text-brand-700">
                Clear filters
              </Link>
            }
          />
        ) : (
          <TableShell>
            <thead className="bg-ink-50/70">
              <tr>
                <th className={thClass}>Customer</th>
                <th className={thClass}>Contact</th>
                <th className={thClass}>Location</th>
                <th className={cn(thClass, "text-right")}>Invoices</th>
                <th className={cn(thClass, "text-right")}>Sales</th>
                <th className={cn(thClass, "text-right")}>Outstanding</th>
                <th className={thClass}>Last invoice</th>
                <th className={thClass} />
              </tr>
            </thead>
            <tbody className="divide-y divide-ink-100">
              {result.items.map((customer) => (
                <tr key={customer.id} className="hover:bg-ink-50/60">
                  <td className={tdClass}>
                    <div className="flex items-center gap-3">
                      <Avatar name={customer.name} size="sm" />
                      <div className="min-w-0">
                        <Link
                          href={`/customers/${customer.id}`}
                          className="block max-w-[220px] truncate font-medium text-ink-900 hover:text-brand-700"
                        >
                          {customer.name}
                        </Link>
                        <p className="text-[10px] text-ink-400">
                          {customer.gstin ? `GSTIN ${customer.gstin}` : customer.customerType}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className={tdClass}>
                    <p className="flex items-center gap-1.5 text-xs text-ink-700">
                      <Phone className="h-3 w-3 text-ink-400" /> {customer.mobile || "—"}
                    </p>
                    <p className="mt-0.5 text-[10px] text-ink-400">{customer.contactPerson || customer.email || "—"}</p>
                  </td>
                  <td className={cn(tdClass, "text-xs text-ink-500")}>
                    {customer.city || "—"}
                    {customer.state ? <span className="block text-[10px] text-ink-400">{customer.state}</span> : null}
                  </td>
                  <td className={cn(tdClass, "tabular text-right")}>{customer.stats.invoiceCount}</td>
                  <td className={cn(tdClass, "tabular text-right font-medium")}>
                    {formatMoney(customer.stats.totalSales)}
                  </td>
                  <td className={cn(tdClass, "tabular text-right")}>
                    {customer.stats.outstanding > 0 ? (
                      <span className="font-semibold text-rose-600">{formatMoney(customer.stats.outstanding)}</span>
                    ) : (
                      <Badge tone="success">clear</Badge>
                    )}
                  </td>
                  <td className={cn(tdClass, "text-xs text-ink-500")}>
                    {formatDate(customer.stats.lastInvoiceDate)}
                  </td>
                  <td className={cn(tdClass, "text-right")}>
                    <Link
                      href={`/customers/${customer.id}`}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-brand-700 hover:text-brand-800"
                    >
                      Open <ArrowRight className="h-3 w-3" />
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
          basePath="/customers"
          params={params}
        />
      </Card>
    </div>
  );
}
