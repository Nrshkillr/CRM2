import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CalendarDays,
  CreditCard,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  ReceiptText,
  Wallet,
} from "lucide-react";
import {
  Avatar,
  Badge,
  ButtonLink,
  Card,
  CardHeader,
  EmptyState,
  InfoRow,
  PageHeader,
  TableShell,
  tdClass,
  thClass,
} from "@/components/ui/primitives";
import { StatusBadge } from "@/components/ui/status-badge";
import { getCustomer } from "@/lib/data";
import { formatDate, formatMoney, formatQty } from "@/lib/format";
import { cn } from "@/lib/utils";

export const metadata = { title: "Customer" };

const TABS = [
  { key: "ledger", label: "Ledger" },
  { key: "invoices", label: "Invoices" },
  { key: "payments", label: "Payments" },
] as const;

export default async function CustomerDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const { id } = await params;
  const { tab } = await searchParams;
  const detail = await getCustomer(id);
  if (!detail) notFound();
  const { customer, stats, invoices, payments, ledger, addresses } = detail;
  const activeTab = (TABS.find((t) => t.key === tab)?.key ?? "ledger") as (typeof TABS)[number]["key"];
  const whatsapp = customer.whatsapp ?? customer.mobile;

  return (
    <div>
      <Link
        href="/customers"
        className="mb-4 inline-flex items-center gap-1.5 text-xs font-medium text-ink-500 hover:text-ink-800"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> All customers
      </Link>

      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-4">
          <Avatar name={customer.name} size="lg" />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-semibold tracking-tight text-ink-900">{customer.name}</h1>
              <Badge tone={customer.isActive ? "success" : "neutral"} dot>
                {customer.isActive ? "Active" : "Inactive"}
              </Badge>
              <Badge tone="brand">{customer.customerType}</Badge>
            </div>
            <p className="mt-1 text-sm text-ink-500">
              {customer.contactPerson || "No contact person"} · {customer.city || "No city"}
              {customer.gstin ? ` · GSTIN ${customer.gstin}` : ""}
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px] text-ink-500">
              <span className="inline-flex items-center gap-1">
                <Phone className="h-3 w-3" /> {customer.mobile || "—"}
              </span>
              <span className="inline-flex items-center gap-1">
                <Mail className="h-3 w-3" /> {customer.email || "—"}
              </span>
              <span className="inline-flex items-center gap-1">
                <CalendarDays className="h-3 w-3" /> Since {formatDate(customer.createdAt)}
              </span>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {customer.mobile ? (
            <a
              href={`tel:${customer.mobile}`}
              className="inline-flex h-9 items-center gap-2 rounded-lg border border-ink-200 bg-white px-3.5 text-sm font-medium text-ink-700 shadow-sm hover:bg-ink-50"
            >
              <Phone className="h-4 w-4" /> Call
            </a>
          ) : null}
          {whatsapp ? (
            <a
              href={`https://wa.me/91${whatsapp.replace(/\D/g, "").slice(-10)}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-9 items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 text-sm font-medium text-emerald-700 hover:bg-emerald-100"
            >
              <MessageCircle className="h-4 w-4" /> WhatsApp
            </a>
          ) : null}
          <ButtonLink href={`/sales?q=${encodeURIComponent(customer.name)}`} variant="primary">
            <ReceiptText className="h-4 w-4" /> View invoices
          </ButtonLink>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: "Lifetime sales", value: formatMoney(stats.totalSales), icon: ReceiptText, tone: "text-ink-900" },
          { label: "Outstanding", value: formatMoney(stats.outstanding), icon: Wallet, tone: "text-rose-600" },
          { label: "Invoices", value: String(stats.invoiceCount), icon: CreditCard, tone: "text-ink-900" },
          { label: "Last invoice", value: formatDate(stats.lastInvoiceDate), icon: CalendarDays, tone: "text-ink-900" },
        ].map((item) => (
          <Card key={item.label} className="flex items-center gap-3 p-4">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-ink-100 text-ink-500">
              <item.icon className="h-4 w-4" />
            </span>
            <div>
              <p className="text-[11px] text-ink-500">{item.label}</p>
              <p className={cn("tabular text-base font-semibold", item.tone)}>{item.value}</p>
            </div>
          </Card>
        ))}
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-3">
        <div className="xl:col-span-2">
          <Card>
            <div className="flex items-center gap-1 border-b border-ink-100 px-3 pt-3">
              {TABS.map((item) => (
                <Link
                  key={item.key}
                  href={`/customers/${customer.id}?tab=${item.key}`}
                  className={cn(
                    "rounded-t-lg border-b-2 px-3 py-2 text-xs font-medium transition-colors",
                    activeTab === item.key
                      ? "border-brand-600 text-brand-700"
                      : "border-transparent text-ink-500 hover:text-ink-800",
                  )}
                >
                  {item.label}
                  {item.key === "invoices" ? ` (${invoices.length})` : item.key === "payments" ? ` (${payments.length})` : ""}
                </Link>
              ))}
            </div>

            {activeTab === "ledger" ? (
              ledger.length === 0 ? (
                <EmptyState icon={Wallet} title="No ledger entries" description="No opening balance, invoices or payments recorded." />
              ) : (
                <TableShell>
                  <thead className="bg-ink-50/70">
                    <tr>
                      <th className={thClass}>Date</th>
                      <th className={thClass}>Particulars</th>
                      <th className={cn(thClass, "text-right")}>Debit</th>
                      <th className={cn(thClass, "text-right")}>Credit</th>
                      <th className={cn(thClass, "text-right")}>Balance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-ink-100">
                    {ledger.map((entry, index) => (
                      <tr key={`${entry.date}-${index}`} className="hover:bg-ink-50/50">
                        <td className={cn(tdClass, "text-xs text-ink-500")}>{formatDate(entry.date)}</td>
                        <td className={tdClass}>
                          <span className="text-xs font-medium text-ink-800">{entry.description}</span>
                          {entry.reference ? (
                            <span className="ml-2 text-[10px] text-ink-400">{entry.reference}</span>
                          ) : null}
                        </td>
                        <td className={cn(tdClass, "tabular text-right text-xs")}>
                          {entry.debit ? formatMoney(entry.debit) : "—"}
                        </td>
                        <td className={cn(tdClass, "tabular text-right text-xs text-emerald-700")}>
                          {entry.credit ? formatMoney(entry.credit) : "—"}
                        </td>
                        <td className={cn(tdClass, "tabular text-right text-xs font-semibold")}>
                          {formatMoney(entry.balance)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="bg-ink-50/70">
                    <tr>
                      <td className={cn(tdClass, "text-xs font-semibold")} colSpan={4}>
                        Closing balance
                      </td>
                      <td className={cn(tdClass, "tabular text-right text-sm font-semibold text-rose-600")}>
                        {formatMoney(ledger[ledger.length - 1]?.balance ?? 0)}
                      </td>
                    </tr>
                  </tfoot>
                </TableShell>
              )
            ) : null}

            {activeTab === "invoices" ? (
              invoices.length === 0 ? (
                <EmptyState icon={ReceiptText} title="No invoices" description="This customer has no sales invoices yet." />
              ) : (
                <TableShell>
                  <thead className="bg-ink-50/70">
                    <tr>
                      <th className={thClass}>Invoice</th>
                      <th className={thClass}>Date</th>
                      <th className={cn(thClass, "text-right")}>Items</th>
                      <th className={cn(thClass, "text-right")}>Total</th>
                      <th className={cn(thClass, "text-right")}>Balance</th>
                      <th className={thClass}>Status</th>
                      <th className={thClass} />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-ink-100">
                    {invoices.map((invoice) => (
                      <tr key={invoice.id} className="hover:bg-ink-50/50">
                        <td className={tdClass}>
                          <Link href={`/sales/${invoice.id}`} className="text-xs font-medium text-brand-700 hover:text-brand-800">
                            {invoice.invoiceNumber}
                          </Link>
                        </td>
                        <td className={cn(tdClass, "text-xs text-ink-500")}>{formatDate(invoice.invoiceDate)}</td>
                        <td className={cn(tdClass, "tabular text-right text-xs")}>{invoice.items.length || "—"}</td>
                        <td className={cn(tdClass, "tabular text-right text-xs font-medium")}>
                          {formatMoney(invoice.totalAmount)}
                        </td>
                        <td className={cn(tdClass, "tabular text-right text-xs")}>
                          {invoice.outstandingAmount ? (
                            <span className="font-medium text-rose-600">{formatMoney(invoice.outstandingAmount)}</span>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className={tdClass}>
                          <StatusBadge status={invoice.paymentStatus} />
                        </td>
                        <td className={cn(tdClass, "text-right")}>
                          <Link href={`/sales/${invoice.id}`} className="text-ink-400 hover:text-brand-700">
                            <ArrowRight className="h-3.5 w-3.5" />
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </TableShell>
              )
            ) : null}

            {activeTab === "payments" ? (
              payments.length === 0 ? (
                <EmptyState icon={Wallet} title="No payments" description="No receipts have been recorded for this customer." />
              ) : (
                <TableShell>
                  <thead className="bg-ink-50/70">
                    <tr>
                      <th className={thClass}>Date</th>
                      <th className={thClass}>Invoice</th>
                      <th className={thClass}>Mode</th>
                      <th className={thClass}>Reference</th>
                      <th className={cn(thClass, "text-right")}>Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-ink-100">
                    {payments.map((payment) => (
                      <tr key={payment.id} className="hover:bg-ink-50/50">
                        <td className={cn(tdClass, "text-xs text-ink-500")}>{formatDate(payment.paymentDate)}</td>
                        <td className={tdClass}>
                          <Link href={`/sales/${payment.invoiceId}`} className="text-xs font-medium text-brand-700">
                            {payment.invoiceNumber}
                          </Link>
                        </td>
                        <td className={cn(tdClass, "text-xs")}>{payment.paymentMode || "—"}</td>
                        <td className={cn(tdClass, "text-xs text-ink-500")}>{payment.reference || "—"}</td>
                        <td className={cn(tdClass, "tabular text-right text-xs font-semibold text-emerald-700")}>
                          {formatMoney(payment.amount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </TableShell>
              )
            ) : null}
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader title="Credit profile" />
            <dl className="px-5 py-2">
              <InfoRow label="Credit limit" value={formatMoney(customer.creditLimit)} />
              <InfoRow label="Payment terms" value={`${customer.paymentTermsDays} days`} />
              <InfoRow label="Opening balance" value={formatMoney(customer.openingBalance)} />
              <InfoRow
                label="Credit used"
                value={
                  customer.creditLimit > 0
                    ? `${Math.min(100, (stats.outstanding / customer.creditLimit) * 100).toFixed(0)}%`
                    : "Not set"
                }
              />
              <InfoRow label="GSTIN" value={customer.gstin} />
              <InfoRow label="PAN" value={customer.pan ?? "—"} />
            </dl>
          </Card>

          <Card>
            <CardHeader title="Addresses" />
            {addresses.length === 0 ? (
              <div className="px-5 py-6 text-center text-xs text-ink-500">
                <MapPin className="mx-auto mb-2 h-4 w-4 text-ink-300" />
                No address on file. Add one from the desktop billing software.
              </div>
            ) : (
              <ul className="divide-y divide-ink-100">
                {addresses.map((address) => (
                  <li key={address.label} className="px-5 py-3">
                    <div className="flex items-center gap-2">
                      <Badge tone={address.isDefault ? "brand" : "neutral"}>{address.label}</Badge>
                    </div>
                    <p className="mt-1.5 text-xs text-ink-600">{address.line || "—"}</p>
                    <p className="text-[11px] text-ink-400">
                      {[address.city, address.state, address.pincode].filter(Boolean).join(", ") || "—"}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card>
            <CardHeader title="Internal notes" description="CRM-only — never written back to Innoventry." />
            <div className="px-5 py-4">
              <p className="text-xs leading-relaxed text-ink-600">
                {customer.notes || "No internal notes yet. Notes are stored in the CRM and are not part of the source backup."}
              </p>
              <div className="mt-3 flex items-center gap-2 text-[10px] text-ink-400">
                <Building2 className="h-3 w-3" /> Assigned to {customer.assignedTo ?? "unassigned"}
              </div>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
