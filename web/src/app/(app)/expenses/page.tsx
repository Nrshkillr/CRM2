import Link from "next/link";
import { CalendarDays, Receipt, Search, Wallet } from "lucide-react";
import {
  Badge,
  Card,
  CardHeader,
  EmptyState,
  PageHeader,
  TableShell,
  inputClass,
  labelClass,
  selectClass,
  tdClass,
  thClass,
} from "@/components/ui/primitives";
import { Pagination } from "@/components/ui/pagination";
import { BarList } from "@/components/charts";
import { demoMode } from "@/lib/auth";
import { getExpenseSummary, listExpenses } from "@/lib/data";
import { createExpense } from "@/lib/actions/expenses";
import { formatDate, formatMoney, titleCase } from "@/lib/format";
import { cn } from "@/lib/utils";

export const metadata = { title: "Expenses" };

const CATEGORIES = ["courier", "transport", "packaging", "loading", "staff", "rent", "utilities", "other"];
const METHODS = ["Cash", "UPI", "Bank transfer", "Cheque", "Card", "Credit"];

export default async function ExpensesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; category?: string; from?: string; to?: string; page?: string }>;
}) {
  const params = await searchParams;
  const page = Number(params.page ?? 1) || 1;
  const [result, summary] = await Promise.all([
    listExpenses({
      q: params.q,
      category: params.category,
      from: params.from,
      to: params.to,
      page,
      pageSize: 25,
    }),
    getExpenseSummary(),
  ]);
  const readOnly = demoMode();

  return (
    <div>
      <PageHeader
        eyebrow="Finance"
        title="Expenses"
        description="Courier, transport, packaging and overhead costs. CRM-owned records, separate from the imported ledger."
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: "Total recorded", value: formatMoney(summary.total), tone: "text-ink-900" },
          { label: "This month", value: formatMoney(summary.monthTotal), tone: "text-ink-900" },
          { label: "Categories in use", value: String(summary.byCategory.length), tone: "text-ink-900" },
          {
            label: "Largest category",
            value: summary.byCategory[0] ? titleCase(summary.byCategory[0].category) : "—",
            tone: "text-brand-700",
          },
        ].map((item) => (
          <Card key={item.label} className="p-4">
            <p className="text-[11px] text-ink-500">{item.label}</p>
            <p className={cn("tabular mt-1 text-lg font-semibold", item.tone)}>{item.value}</p>
          </Card>
        ))}
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <form className="flex flex-wrap items-end gap-2 border-b border-ink-100 px-4 py-3" action="/expenses">
            <div className="relative min-w-[200px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
              <input
                name="q"
                defaultValue={params.q}
                placeholder="Search vendor, reference or notes…"
                className={cn(inputClass, "pl-9")}
              />
            </div>
            <select name="category" defaultValue={params.category ?? ""} className={cn(selectClass, "w-auto min-w-[140px]")}>
              <option value="">All categories</option>
              {CATEGORIES.map((category) => (
                <option key={category} value={category}>
                  {titleCase(category)}
                </option>
              ))}
            </select>
            <input type="date" name="from" defaultValue={params.from} className={cn(inputClass, "w-[140px]")} aria-label="From" />
            <input type="date" name="to" defaultValue={params.to} className={cn(inputClass, "w-[140px]")} aria-label="To" />
            <button type="submit" className="h-9 rounded-lg bg-ink-900 px-4 text-xs font-medium text-white hover:bg-ink-800">
              Filter
            </button>
          </form>

          {result.items.length === 0 ? (
            <EmptyState
              icon={Receipt}
              title="No expenses match"
              description="Record a courier bill or clear the filters."
            />
          ) : (
            <TableShell>
              <thead className="bg-ink-50/70">
                <tr>
                  <th className={thClass}>Date</th>
                  <th className={thClass}>Category</th>
                  <th className={thClass}>Vendor</th>
                  <th className={thClass}>Reference</th>
                  <th className={thClass}>Method</th>
                  <th className={cn(thClass, "text-right")}>Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-100">
                {result.items.map((expense) => (
                  <tr key={expense.id} className="hover:bg-ink-50/60">
                    <td className={cn(tdClass, "text-xs text-ink-500")}>{formatDate(expense.expenseDate)}</td>
                    <td className={tdClass}>
                      <Badge tone="neutral">{titleCase(expense.category)}</Badge>
                    </td>
                    <td className={tdClass}>
                      <p className="max-w-[200px] truncate text-xs font-medium text-ink-800">{expense.vendor || "—"}</p>
                      {expense.notes ? <p className="max-w-[220px] truncate text-[10px] text-ink-400">{expense.notes}</p> : null}
                    </td>
                    <td className={cn(tdClass, "font-mono text-[10px] text-ink-500")}>{expense.reference || "—"}</td>
                    <td className={cn(tdClass, "text-xs text-ink-500")}>{expense.paymentMethod || "—"}</td>
                    <td className={cn(tdClass, "tabular text-right text-xs font-semibold")}>{formatMoney(expense.amount)}</td>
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
            basePath="/expenses"
            params={params}
          />
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader title="Spend by category" description="All recorded expenses." />
            <div className="p-5">
              <BarList
                items={summary.byCategory.map((item) => ({
                  label: titleCase(item.category),
                  value: item.amount,
                }))}
                valueFormatter={formatMoney}
                tone="amber"
              />
            </div>
          </Card>

          <Card>
            <CardHeader title="Add expense" description={readOnly ? "Read-only in demo mode." : "Stored in the CRM only."} />
            <form action={createExpense} className="space-y-3 p-5">
              <div>
                <label className={labelClass} htmlFor="category">
                  Category
                </label>
                <select id="category" name="category" className={selectClass} disabled={readOnly} defaultValue="courier">
                  {CATEGORIES.map((category) => (
                    <option key={category} value={category}>
                      {titleCase(category)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={labelClass} htmlFor="expenseDate">
                    Date
                  </label>
                  <input
                    id="expenseDate"
                    name="expenseDate"
                    type="date"
                    required
                    defaultValue={new Date().toISOString().slice(0, 10)}
                    className={inputClass}
                    disabled={readOnly}
                  />
                </div>
                <div>
                  <label className={labelClass} htmlFor="amount">
                    Amount (₹)
                  </label>
                  <input
                    id="amount"
                    name="amount"
                    type="number"
                    min="1"
                    step="0.01"
                    required
                    className={inputClass}
                    disabled={readOnly}
                  />
                </div>
              </div>
              <div>
                <label className={labelClass} htmlFor="vendor">
                  Vendor
                </label>
                <input id="vendor" name="vendor" placeholder="Courier or service provider" className={inputClass} disabled={readOnly} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={labelClass} htmlFor="paymentMethod">
                    Paid by
                  </label>
                  <select id="paymentMethod" name="paymentMethod" className={selectClass} disabled={readOnly} defaultValue="Cash">
                    {METHODS.map((method) => (
                      <option key={method} value={method}>
                        {method}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={labelClass} htmlFor="reference">
                    Reference
                  </label>
                  <input id="reference" name="reference" className={inputClass} disabled={readOnly} />
                </div>
              </div>
              <div>
                <label className={labelClass} htmlFor="notes">
                  Notes
                </label>
                <textarea
                  id="notes"
                  name="notes"
                  rows={2}
                  className="w-full rounded-lg border border-ink-200 bg-white px-3 py-2 text-sm placeholder:text-ink-400 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
                  disabled={readOnly}
                />
              </div>
              <button
                type="submit"
                disabled={readOnly}
                className="inline-flex h-9 w-full items-center justify-center gap-2 rounded-lg bg-brand-700 text-sm font-medium text-white hover:bg-brand-800 disabled:pointer-events-none disabled:opacity-50"
              >
                <Wallet className="h-4 w-4" /> Save expense
              </button>
              {readOnly ? (
                <p className="text-center text-[10px] text-ink-400">Connect Supabase to record expenses.</p>
              ) : null}
            </form>
          </Card>

          <Card className="p-4">
            <p className="flex items-center gap-2 text-[11px] font-semibold text-ink-700">
              <CalendarDays className="h-3.5 w-3.5 text-brand-600" /> Month to date
            </p>
            <p className="tabular mt-1 text-xl font-semibold text-ink-900">{formatMoney(summary.monthTotal)}</p>
            <p className="text-[10px] text-ink-400">
              {summary.total > 0 ? `${((summary.monthTotal / summary.total) * 100).toFixed(0)}% of all recorded spend` : "No spend recorded"}
            </p>
            <Link href="/reports" className="mt-2 inline-block text-[10px] font-semibold text-brand-700">
              Open financial reports →
            </Link>
          </Card>
        </div>
      </div>
    </div>
  );
}
