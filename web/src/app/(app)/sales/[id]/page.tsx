import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  Building2,
  CalendarDays,
  FileText,
  Info,
  MapPin,
  Phone,
  ShieldCheck,
  Truck,
  Wallet,
} from "lucide-react";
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
import { PrintButton } from "@/components/print-button";
import { StatusBadge } from "@/components/ui/status-badge";
import { getInvoice, getSettings } from "@/lib/data";
import { formatDate, formatMoney, formatQty } from "@/lib/format";
import { cn } from "@/lib/utils";

export const metadata = { title: "Invoice" };

export default async function InvoiceDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [invoice, company] = await Promise.all([getInvoice(id), getSettings()]);
  if (!invoice) notFound();

  const balance = invoice.outstandingAmount;
  const itemCount = invoice.items.reduce((sum, item) => sum + item.quantity, 0);

  return (
    <div>
      <div className="no-print">
        <Link href="/sales" className="mb-4 inline-flex items-center gap-1.5 text-xs font-medium text-ink-500 hover:text-ink-800">
          <ArrowLeft className="h-3.5 w-3.5" /> Sales register
        </Link>
        <PageHeader
          eyebrow="Sales invoice"
          title={invoice.invoiceNumber}
          description={`${formatDate(invoice.invoiceDate)} · ${invoice.customerName || "Walk-in customer"} · ${invoice.items.length} line items`}
          actions={
            <>
              <PrintButton />
              {invoice.customerId ? (
                <ButtonLink href={`/customers/${invoice.customerId}`} variant="secondary">
                  Customer ledger
                </ButtonLink>
              ) : null}
              <ButtonLink href="/credit" variant="primary">
                <Wallet className="h-4 w-4" /> Collect payment
              </ButtonLink>
            </>
          }
        />
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2 no-print">
        <StatusBadge status={invoice.paymentStatus} />
        {invoice.isCancelled ? <Badge tone="danger">Cancelled in source</Badge> : null}
        {invoice.sourceStatus ? <Badge tone="neutral">Source status: {invoice.sourceStatus}</Badge> : null}
        <Badge tone="brand">Imported · read-only</Badge>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Card className="overflow-hidden xl:col-span-2">
          <div className="flex flex-wrap items-start justify-between gap-6 border-b border-ink-100 bg-ink-50/50 px-6 py-6">
            <div>
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-700 text-sm font-bold text-white">
                  {company.companyName.slice(0, 1)}
                </span>
                <div>
                  <p className="text-sm font-semibold text-ink-900">{company.companyName}</p>
                  <p className="text-[10px] text-ink-500">GSTIN {company.gstin || "—"}</p>
                </div>
              </div>
              <p className="mt-3 max-w-xs text-[11px] leading-relaxed text-ink-500">
                {[company.address, company.city, company.state, company.pincode].filter(Boolean).join(", ")}
                <br />
                {company.phone} {company.email ? `· ${company.email}` : ""}
              </p>
            </div>
            <div className="text-right">
              <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-ink-400">Tax invoice</p>
              <p className="mt-1 text-lg font-semibold tracking-tight text-ink-900">{invoice.invoiceNumber}</p>
              <p className="mt-1 text-[11px] text-ink-500">Date {formatDate(invoice.invoiceDate)}</p>
              <p className="text-[11px] text-ink-500">Due {formatDate(invoice.dueDate)}</p>
            </div>
          </div>

          <div className="grid gap-6 border-b border-ink-100 px-6 py-5 sm:grid-cols-2">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wide text-ink-400">Billed to</p>
              <p className="mt-1.5 text-sm font-semibold text-ink-900">{invoice.customerName || "Walk-in customer"}</p>
              <p className="mt-1 whitespace-pre-line text-[11px] leading-relaxed text-ink-500">
                {invoice.billingAddress || invoice.customerCity || "No billing address on file"}
              </p>
              {invoice.customerMobile ? (
                <p className="mt-1 flex items-center gap-1 text-[11px] text-ink-500">
                  <Phone className="h-3 w-3" /> {invoice.customerMobile}
                </p>
              ) : null}
            </div>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wide text-ink-400">Shipping</p>
              <p className="mt-1.5 whitespace-pre-line text-[11px] leading-relaxed text-ink-500">
                {invoice.shippingAddress || "Same as billing / counter sale"}
              </p>
            </div>
          </div>

          {invoice.items.length === 0 ? (
            <EmptyState
              icon={FileText}
              title="Line items not available"
              description="This invoice was imported before line-item mapping or has no item lines in the source."
            />
          ) : (
            <TableShell>
              <thead className="bg-ink-50/70">
                <tr>
                  <th className={thClass}>#</th>
                  <th className={thClass}>Item</th>
                  <th className={cn(thClass, "text-right")}>Qty</th>
                  <th className={cn(thClass, "text-right")}>Rate</th>
                  <th className={cn(thClass, "text-right")}>Disc</th>
                  <th className={cn(thClass, "text-right")}>Tax</th>
                  <th className={cn(thClass, "text-right")}>Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-100">
                {invoice.items.map((item, index) => (
                  <tr key={item.id}>
                    <td className={cn(tdClass, "text-xs text-ink-400")}>{index + 1}</td>
                    <td className={tdClass}>
                      <p className="text-xs font-medium text-ink-800">{item.name}</p>
                      <p className="text-[10px] text-ink-400">
                        {item.sku || "—"} · {item.unit}
                      </p>
                    </td>
                    <td className={cn(tdClass, "tabular text-right text-xs")}>{formatQty(item.quantity)}</td>
                    <td className={cn(tdClass, "tabular text-right text-xs")}>{formatMoney(item.rate, true)}</td>
                    <td className={cn(tdClass, "tabular text-right text-xs")}>
                      {item.discountAmount ? formatMoney(item.discountAmount) : "—"}
                    </td>
                    <td className={cn(tdClass, "tabular text-right text-xs")}>
                      {item.taxAmount ? formatMoney(item.taxAmount) : "—"}
                      <span className="block text-[10px] text-ink-400">{item.taxRate || 0}%</span>
                    </td>
                    <td className={cn(tdClass, "tabular text-right text-xs font-medium")}>
                      {formatMoney(item.totalAmount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </TableShell>
          )}

          <div className="flex flex-col items-end gap-1 border-t border-ink-100 px-6 py-5 text-xs">
            <div className="flex w-full max-w-xs justify-between py-1">
              <span className="text-ink-500">Taxable value</span>
              <span className="tabular font-medium text-ink-800">{formatMoney(invoice.taxableAmount, true)}</span>
            </div>
            <div className="flex w-full max-w-xs justify-between py-1">
              <span className="text-ink-500">Tax</span>
              <span className="tabular font-medium text-ink-800">{formatMoney(invoice.taxAmount, true)}</span>
            </div>
            {invoice.freightAmount ? (
              <div className="flex w-full max-w-xs justify-between py-1">
                <span className="text-ink-500">Freight / other charges</span>
                <span className="tabular font-medium text-ink-800">{formatMoney(invoice.freightAmount, true)}</span>
              </div>
            ) : null}
            {invoice.roundOff ? (
              <div className="flex w-full max-w-xs justify-between py-1">
                <span className="text-ink-500">Round off</span>
                <span className="tabular font-medium text-ink-800">{formatMoney(invoice.roundOff, true)}</span>
              </div>
            ) : null}
            <div className="mt-2 flex w-full max-w-xs justify-between border-t border-ink-200 pt-2.5">
              <span className="font-semibold text-ink-900">Invoice total</span>
              <span className="tabular text-base font-semibold text-ink-900">{formatMoney(invoice.totalAmount, true)}</span>
            </div>
            <div className="flex w-full max-w-xs justify-between py-1">
              <span className="text-ink-500">Received</span>
              <span className="tabular font-medium text-emerald-700">{formatMoney(invoice.receivedAmount, true)}</span>
            </div>
            <div className="flex w-full max-w-xs justify-between">
              <span className="font-semibold text-rose-700">Balance due</span>
              <span className="tabular font-semibold text-rose-700">{formatMoney(balance, true)}</span>
            </div>
          </div>
          <div className="border-t border-ink-100 px-6 py-3 text-[10px] text-ink-400">
            {itemCount ? `${formatQty(itemCount)} units across ${invoice.items.length} lines. ` : ""}
            This document is a CRM view of an Innoventry transaction. The source record is never edited.
          </div>
        </Card>

        <div className="space-y-4 no-print">
          <Card>
            <CardHeader title="Payment summary" />
            <div className="space-y-4 p-5">
              <div className="flex items-center justify-between">
                <StatusBadge status={invoice.paymentStatus} />
                <span className="text-[11px] text-ink-400">Due {formatDate(invoice.dueDate)}</span>
              </div>
              <div>
                <div className="flex justify-between text-[11px] text-ink-500">
                  <span>Collected</span>
                  <span className="tabular font-medium text-ink-800">
                    {formatMoney(invoice.receivedAmount)} / {formatMoney(invoice.totalAmount)}
                  </span>
                </div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-ink-100">
                  <div
                    className="h-full rounded-full bg-emerald-500"
                    style={{
                      width: `${invoice.totalAmount ? Math.min(100, (invoice.receivedAmount / invoice.totalAmount) * 100) : 0}%`,
                    }}
                  />
                </div>
              </div>
              {invoice.daysOverdue && invoice.outstandingAmount > 0 ? (
                <div className="flex items-start gap-2 rounded-lg bg-rose-50 px-3 py-2 text-[11px] text-rose-700 ring-1 ring-inset ring-rose-100">
                  <CalendarDays className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>
                    Overdue by <strong>{invoice.daysOverdue} days</strong>. Follow up with the customer.
                  </span>
                </div>
              ) : null}
              <dl className="space-y-2 border-t border-ink-100 pt-3 text-[11px]">
                <div className="flex justify-between">
                  <dt className="text-ink-500">Total</dt>
                  <dd className="tabular font-medium text-ink-800">{formatMoney(invoice.totalAmount)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-ink-500">Received</dt>
                  <dd className="tabular font-medium text-emerald-700">{formatMoney(invoice.receivedAmount)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-ink-500">Returns</dt>
                  <dd className="tabular font-medium text-ink-800">{formatMoney(invoice.returnAmount)}</dd>
                </div>
                <div className="flex justify-between border-t border-ink-100 pt-2">
                  <dt className="font-semibold text-ink-700">Balance</dt>
                  <dd className="tabular font-semibold text-rose-600">{formatMoney(invoice.outstandingAmount)}</dd>
                </div>
              </dl>
            </div>
          </Card>

          <Card>
            <CardHeader title={`Payments (${invoice.payments.length})`} description="Receipts recorded against this invoice." />
            {invoice.payments.length === 0 ? (
              <EmptyState icon={Wallet} title="No payments" description="This invoice is fully unpaid." />
            ) : (
              <ul className="divide-y divide-ink-100">
                {invoice.payments.map((payment) => (
                  <li key={payment.id} className="flex items-center justify-between gap-3 px-5 py-3">
                    <div>
                      <p className="text-xs font-medium text-ink-800">{formatMoney(payment.amount)}</p>
                      <p className="text-[10px] text-ink-400">
                        {formatDate(payment.paymentDate)} · {payment.paymentMode || "—"}
                      </p>
                    </div>
                    {payment.reference ? <Badge tone="neutral">{payment.reference}</Badge> : null}
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card>
            <CardHeader title="Source & audit" />
            <div className="space-y-2.5 p-5 text-[11px]">
              <p className="flex items-center gap-2 text-ink-600">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" /> Imported from Innoventry
              </p>
              <div className="flex justify-between gap-3">
                <span className="text-ink-500">Source ID</span>
                <span className="font-mono text-[10px] text-ink-700">{invoice.sourceId}</span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-ink-500">Last modified</span>
                <span className="text-ink-700">{formatDate(invoice.invoiceDate)}</span>
              </div>
              <p className="flex items-start gap-1.5 rounded-lg bg-ink-50 px-2.5 py-2 text-[10px] leading-relaxed text-ink-500">
                <Info className="mt-0.5 h-3 w-3 shrink-0" />
                Invoice values cannot be edited in the CRM. Correct the bill in Innoventry and the next sync will
                update it.
              </p>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
