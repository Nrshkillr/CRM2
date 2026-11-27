import Link from "next/link";
import { Boxes, Phone, Plus, Search, Truck, Wallet } from "lucide-react";
import {
  Avatar,
  Badge,
  ButtonLink,
  Card,
  CardHeader,
  EmptyState,
  PageHeader,
  TableShell,
  inputClass,
  tdClass,
  thClass,
} from "@/components/ui/primitives";
import { listSupplierPayments, listSuppliers } from "@/lib/data";
import { formatDate, formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";

export const metadata = { title: "Suppliers" };

export default async function SuppliersPage() {
  const [suppliers, payments] = await Promise.all([listSuppliers(), listSupplierPayments()]);
  const totalOutstanding = suppliers.reduce((sum, supplier) => sum + (supplier.outstanding ?? 0), 0);
  const activeCount = suppliers.filter((supplier) => supplier.isActive).length;
  const purchaseCount = suppliers.reduce((sum, supplier) => sum + (supplier.purchaseCount ?? 0), 0);

  return (
    <div>
      <PageHeader
        eyebrow="Purchasing"
        title="Suppliers"
        description="Sundry creditors imported from Innoventry with payment terms and outstanding balances."
        actions={
          <>
            <ButtonLink href="/purchases" variant="secondary">
              <Truck className="h-4 w-4" /> Purchase register
            </ButtonLink>
            <ButtonLink href="/purchases" variant="primary">
              <Plus className="h-4 w-4" /> Record purchase
            </ButtonLink>
          </>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: "Suppliers", value: suppliers.length, tone: "text-ink-900" },
          { label: "Active", value: activeCount, tone: "text-emerald-700" },
          { label: "Purchases", value: purchaseCount, tone: "text-ink-900" },
          { label: "Payable balance", value: formatMoney(totalOutstanding), tone: "text-rose-600" },
        ].map((item) => (
          <Card key={item.label} className="p-4">
            <p className="text-[11px] text-ink-500">{item.label}</p>
            <p className={cn("tabular mt-1 text-xl font-semibold", item.tone)}>
              {typeof item.value === "number" ? item.value.toLocaleString("en-IN") : item.value}
            </p>
          </Card>
        ))}
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader
            title="Supplier ledger"
            description="Contact details and balances from the latest verified backup."
            action={
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-400" />
                <input placeholder="Search suppliers…" className={cn(inputClass, "h-8 w-[180px] pl-8 text-xs")} />
              </div>
            }
          />
          {suppliers.length === 0 ? (
            <EmptyState
              icon={Boxes}
              title="No suppliers imported"
              description="Suppliers appear here after a backup containing creditor ledgers is synced."
            />
          ) : (
            <TableShell>
              <thead className="bg-ink-50/70">
                <tr>
                  <th className={thClass}>Supplier</th>
                  <th className={thClass}>Contact</th>
                  <th className={thClass}>Location</th>
                  <th className={thClass}>Terms</th>
                  <th className={cn(thClass, "text-right")}>Purchases</th>
                  <th className={cn(thClass, "text-right")}>Payable</th>
                  <th className={thClass}>Last purchase</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-100">
                {suppliers.map((supplier) => (
                  <tr key={supplier.id} className="hover:bg-ink-50/60">
                    <td className={tdClass}>
                      <div className="flex items-center gap-3">
                        <Avatar name={supplier.name} size="sm" />
                        <div className="min-w-0">
                          <p className="max-w-[200px] truncate text-xs font-medium text-ink-900">{supplier.name}</p>
                          <p className="text-[10px] text-ink-400">{supplier.gstin || "No GSTIN"}</p>
                        </div>
                      </div>
                    </td>
                    <td className={tdClass}>
                      <p className="flex items-center gap-1.5 text-xs text-ink-700">
                        <Phone className="h-3 w-3 text-ink-400" /> {supplier.mobile || "—"}
                      </p>
                      <p className="mt-0.5 text-[10px] text-ink-400">{supplier.contactPerson || supplier.email || "—"}</p>
                    </td>
                    <td className={cn(tdClass, "text-xs text-ink-500")}>{supplier.city || "—"}</td>
                    <td className={tdClass}>
                      <Badge tone="neutral">{supplier.paymentTerms ? `${supplier.paymentTerms} days` : "—"}</Badge>
                    </td>
                    <td className={cn(tdClass, "tabular text-right text-xs")}>{supplier.purchaseCount ?? 0}</td>
                    <td className={cn(tdClass, "tabular text-right text-xs")}>
                      {(supplier.outstanding ?? 0) > 0 ? (
                        <span className="font-semibold text-rose-600">{formatMoney(supplier.outstanding)}</span>
                      ) : (
                        <Badge tone="success">clear</Badge>
                      )}
                    </td>
                    <td className={cn(tdClass, "text-xs text-ink-500")}>{formatDate(supplier.lastPurchaseDate)}</td>
                  </tr>
                ))}
              </tbody>
            </TableShell>
          )}
        </Card>

        <Card>
          <CardHeader
            title="Supplier payments"
            description="Payments recorded against purchase invoices."
            action={
              <Link href="/purchases" className="text-[11px] font-semibold text-brand-700">
                All →
              </Link>
            }
          />
          {payments.length === 0 ? (
            <EmptyState icon={Wallet} title="No payments" description="Supplier payments will appear here." />
          ) : (
            <ul className="divide-y divide-ink-100">
              {payments.slice(0, 8).map((payment) => (
                <li key={payment.id} className="flex items-center justify-between gap-3 px-5 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-medium text-ink-800">{payment.supplierName}</p>
                    <p className="mt-0.5 text-[10px] text-ink-400">
                      {payment.purchaseNumber || "On account"} · {formatDate(payment.paymentDate)} · {payment.paymentMode}
                    </p>
                  </div>
                  <p className="tabular shrink-0 text-xs font-semibold text-emerald-700">{formatMoney(payment.amount)}</p>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Card className="mt-4 p-5">
        <p className="flex items-center gap-2 text-xs font-semibold text-ink-800">
          <Wallet className="h-4 w-4 text-brand-600" /> How supplier balances work
        </p>
        <p className="mt-1.5 max-w-3xl text-[11px] leading-relaxed text-ink-500">
          Payable balances are calculated from imported purchase invoices minus supplier payments. The CRM never
          posts journals back to Innoventry — any correction should be made in the billing software and picked up on
          the next verified sync.
        </p>
      </Card>
    </div>
  );
}
