import Link from "next/link";
import { ArrowRight, PackageCheck, ReceiptText, Search, ShoppingCart, Wallet } from "lucide-react";
import {
  Badge,
  ButtonLink,
  Card,
  EmptyState,
  PageHeader,
  TableShell,
  inputClass,
  tdClass,
  thClass,
} from "@/components/ui/primitives";
import { Pagination } from "@/components/ui/pagination";
import { StatusBadge } from "@/components/ui/status-badge";
import { listPurchases, listSupplierPayments } from "@/lib/data";
import { formatDate, formatMoney, formatQty } from "@/lib/format";
import { cn } from "@/lib/utils";

export const metadata = { title: "Purchases" };

export default async function PurchasesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; page?: string }>;
}) {
  const params = await searchParams;
  const page = Number(params.page ?? 1) || 1;
  const [result, payments] = await Promise.all([
    listPurchases({ q: params.q, page, pageSize: 20 }),
    listSupplierPayments(),
  ]);
  const pageTotal = result.items.reduce((sum, purchase) => sum + purchase.totalAmount, 0);
  const pagePaid = result.items.reduce((sum, purchase) => sum + purchase.paidAmount, 0);
  const pageOutstanding = result.items.reduce((sum, purchase) => sum + purchase.outstandingAmount, 0);

  return (
    <div>
      <PageHeader
        eyebrow="Purchasing"
        title="Purchases"
        description="Goods received from suppliers, with tax, payment status and item-level detail."
        actions={
          <ButtonLink href="/suppliers" variant="secondary">
            <ShoppingCart className="h-4 w-4" /> Suppliers
          </ButtonLink>
        }
      />

      <div className="mb-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: "Purchase invoices", value: result.total.toLocaleString("en-IN"), tone: "text-ink-900" },
          { label: "Value on this page", value: formatMoney(pageTotal), tone: "text-ink-900" },
          { label: "Paid on this page", value: formatMoney(pagePaid), tone: "text-emerald-700" },
          { label: "Payable on this page", value: formatMoney(pageOutstanding), tone: "text-rose-600" },
        ].map((item) => (
          <Card key={item.label} className="p-4">
            <p className="text-[11px] text-ink-500">{item.label}</p>
            <p className={cn("tabular mt-1 text-lg font-semibold", item.tone)}>{item.value}</p>
          </Card>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <form className="flex gap-2 border-b border-ink-100 px-4 py-3" action="/purchases">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
              <input
                name="q"
                defaultValue={params.q}
                placeholder="Search purchase number or supplier…"
                className={cn(inputClass, "pl-9")}
              />
            </div>
            <button type="submit" className="h-9 rounded-lg bg-ink-900 px-4 text-xs font-medium text-white hover:bg-ink-800">
              Search
            </button>
          </form>

          {result.items.length === 0 ? (
            <EmptyState
              icon={ShoppingCart}
              title="No purchase invoices"
              description="Purchase data appears after a backup containing purchase transactions is synced."
            />
          ) : (
            <TableShell>
              <thead className="bg-ink-50/70">
                <tr>
                  <th className={thClass}>Purchase</th>
                  <th className={thClass}>Supplier</th>
                  <th className={thClass}>Date</th>
                  <th className={thClass}>Due</th>
                  <th className={cn(thClass, "text-right")}>Items</th>
                  <th className={cn(thClass, "text-right")}>Total</th>
                  <th className={cn(thClass, "text-right")}>Paid</th>
                  <th className={cn(thClass, "text-right")}>Balance</th>
                  <th className={thClass}>Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-100">
                {result.items.map((purchase) => (
                  <tr key={purchase.id} className="hover:bg-ink-50/60">
                    <td className={tdClass}>
                      <p className="text-xs font-semibold text-ink-900">{purchase.purchaseNumber}</p>
                      <p className="text-[10px] text-ink-400">{purchase.items.length} line items</p>
                    </td>
                    <td className={tdClass}>
                      <p className="max-w-[190px] truncate text-xs font-medium text-ink-800">{purchase.supplierName}</p>
                    </td>
                    <td className={cn(tdClass, "text-xs text-ink-500")}>{formatDate(purchase.purchaseDate)}</td>
                    <td className={cn(tdClass, "text-xs text-ink-500")}>{formatDate(purchase.dueDate)}</td>
                    <td className={cn(tdClass, "tabular text-right text-xs text-ink-500")}>
                      {formatQty(purchase.items.reduce((sum, item) => sum + item.quantity, 0))}
                    </td>
                    <td className={cn(tdClass, "tabular text-right text-xs font-medium")}>{formatMoney(purchase.totalAmount)}</td>
                    <td className={cn(tdClass, "tabular text-right text-xs text-emerald-700")}>
                      {formatMoney(purchase.paidAmount)}
                    </td>
                    <td className={cn(tdClass, "tabular text-right text-xs")}>
                      {purchase.outstandingAmount > 0 ? (
                        <span className="font-semibold text-rose-600">{formatMoney(purchase.outstandingAmount)}</span>
                      ) : (
                        <span className="text-ink-400">—</span>
                      )}
                    </td>
                    <td className={tdClass}>
                      <StatusBadge status={purchase.paymentStatus} />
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
            basePath="/purchases"
            params={params}
          />
        </Card>

        <div className="space-y-4">
          <Card>
            <div className="flex items-center justify-between border-b border-ink-100 px-5 py-4">
              <div>
                <h2 className="text-sm font-semibold text-ink-900">Recent supplier payments</h2>
                <p className="mt-0.5 text-xs text-ink-500">Money paid against purchases.</p>
              </div>
              <Wallet className="h-4 w-4 text-ink-400" />
            </div>
            {payments.length === 0 ? (
              <EmptyState icon={Wallet} title="No payments" description="Supplier payments will appear here." />
            ) : (
              <ul className="divide-y divide-ink-100">
                {payments.slice(0, 8).map((payment) => (
                  <li key={payment.id} className="flex items-center justify-between gap-3 px-5 py-3">
                    <div className="min-w-0">
                      <p className="truncate text-xs font-medium text-ink-800">{payment.supplierName}</p>
                      <p className="mt-0.5 text-[10px] text-ink-400">
                        {payment.purchaseNumber || "On account"} · {formatDate(payment.paymentDate)}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="tabular text-xs font-semibold text-emerald-700">{formatMoney(payment.amount)}</p>
                      <p className="text-[10px] text-ink-400">{payment.paymentMode}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card className="p-5">
            <p className="flex items-center gap-2 text-xs font-semibold text-ink-800">
              <PackageCheck className="h-4 w-4 text-brand-600" /> Purchase data availability
            </p>
            <p className="mt-1.5 text-[11px] leading-relaxed text-ink-500">
              The inspected backup contained sales and payment data but no purchase vouchers. This module is wired to
              the schema and will populate automatically once a backup with purchase transactions is imported.
            </p>
            <Link href="/settings" className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-brand-700">
              Check sync history <ArrowRight className="h-3 w-3" />
            </Link>
          </Card>
        </div>
      </div>
    </div>
  );
}
