import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  CheckCircle2,
  Circle,
  MapPin,
  Package,
  ReceiptText,
  Save,
  Truck,
} from "lucide-react";
import {
  Badge,
  ButtonLink,
  Card,
  CardHeader,
  InfoRow,
  PageHeader,
  inputClass,
  labelClass,
  selectClass,
} from "@/components/ui/primitives";
import { StatusBadge } from "@/components/ui/status-badge";
import { demoMode } from "@/lib/auth";
import { getDispatch, getInvoice } from "@/lib/data";
import { formatDate, formatMoney } from "@/lib/format";
import { updateDispatch } from "@/lib/actions/dispatch";
import { cn } from "@/lib/utils";

export const metadata = { title: "Dispatch" };

export default async function DispatchDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const dispatch = await getDispatch(id);
  if (!dispatch) notFound();
  const invoice = await getInvoice(dispatch.invoiceId);
  const readOnly = demoMode();
  const steps = [
    { key: "packed", label: "Packed", done: dispatch.packingStatus !== "not_packed", date: null },
    { key: "dispatched", label: "Dispatched", done: Boolean(dispatch.dispatchDate), date: dispatch.dispatchDate },
    {
      key: "in_transit",
      label: "In transit",
      done: ["in_transit", "delivered"].includes(dispatch.dispatchStatus),
      date: null,
    },
    { key: "delivered", label: "Delivered", done: dispatch.dispatchStatus === "delivered", date: dispatch.actualDeliveryDate },
  ];

  return (
    <div>
      <Link href="/dispatches" className="mb-4 inline-flex items-center gap-1.5 text-xs font-medium text-ink-500 hover:text-ink-800">
        <ArrowLeft className="h-3.5 w-3.5" /> Dispatch board
      </Link>
      <PageHeader
        eyebrow="Dispatch record"
        title={dispatch.invoiceNumber}
        description={`${dispatch.customerName} · ${dispatch.city || "No city"} · ${dispatch.parcelsCount} parcel(s)`}
        actions={
          <>
            <ButtonLink href={`/sales/${dispatch.invoiceId}`} variant="secondary">
              <ReceiptText className="h-4 w-4" /> Invoice
            </ButtonLink>
            <StatusBadge status={dispatch.dispatchStatus} kind="dispatch" />
          </>
        }
      />

      {readOnly ? (
        <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-[11px] text-amber-900">
          Demo mode is read-only. Connect Supabase to update dispatch status, courier and tracking details.
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          <Card>
            <CardHeader title="Shipment timeline" description="Milestones recorded in the CRM." />
            <div className="px-5 py-6">
              <ol className="relative flex justify-between gap-2">
                <div className="absolute left-0 right-0 top-3.5 h-0.5 bg-ink-100" />
                {steps.map((step) => (
                  <li key={step.key} className="relative z-10 flex flex-1 flex-col items-center text-center">
                    <span
                      className={cn(
                        "flex h-7 w-7 items-center justify-center rounded-full ring-4 ring-white",
                        step.done ? "bg-emerald-500 text-white" : "bg-ink-200 text-ink-400",
                      )}
                    >
                      {step.done ? <CheckCircle2 className="h-4 w-4" /> : <Circle className="h-3 w-3" />}
                    </span>
                    <span className="mt-2 text-[11px] font-medium text-ink-700">{step.label}</span>
                    <span className="text-[10px] text-ink-400">{step.date ? formatDate(step.date) : "—"}</span>
                  </li>
                ))}
              </ol>
              {dispatch.expectedDeliveryDate ? (
                <p className="mt-6 flex items-center justify-center gap-1.5 rounded-lg bg-ink-50 py-2 text-[11px] text-ink-600">
                  <MapPin className="h-3.5 w-3.5 text-brand-600" /> Expected delivery{" "}
                  <strong className="font-semibold">{formatDate(dispatch.expectedDeliveryDate)}</strong>
                </p>
              ) : null}
            </div>
          </Card>

          <Card>
            <CardHeader title="Update dispatch" description="Only CRM fields are changed; the invoice is untouched." />
            <form action={updateDispatch} className="grid gap-4 p-5 sm:grid-cols-2">
              <input type="hidden" name="id" value={dispatch.id} />
              <div>
                <label className={labelClass} htmlFor="packing_status">
                  Packing status
                </label>
                <select
                  id="packing_status"
                  name="packing_status"
                  defaultValue={dispatch.packingStatus}
                  className={selectClass}
                  disabled={readOnly}
                >
                  <option value="not_packed">Not packed</option>
                  <option value="packed">Packed</option>
                  <option value="ready">Ready for pickup</option>
                </select>
              </div>
              <div>
                <label className={labelClass} htmlFor="dispatch_status">
                  Dispatch status
                </label>
                <select
                  id="dispatch_status"
                  name="dispatch_status"
                  defaultValue={dispatch.dispatchStatus}
                  className={selectClass}
                  disabled={readOnly}
                >
                  <option value="not_dispatched">Not dispatched</option>
                  <option value="ready">Ready</option>
                  <option value="dispatched">Dispatched</option>
                  <option value="in_transit">In transit</option>
                  <option value="delivered">Delivered</option>
                  <option value="failed">Failed</option>
                  <option value="returned">Returned</option>
                </select>
              </div>
              <div>
                <label className={labelClass} htmlFor="courier_company">
                  Courier
                </label>
                <input
                  id="courier_company"
                  name="courier_company"
                  defaultValue={dispatch.courierCompany ?? ""}
                  placeholder="Delhivery, Blue Dart…"
                  className={inputClass}
                  disabled={readOnly}
                />
              </div>
              <div>
                <label className={labelClass} htmlFor="tracking_number">
                  Tracking number
                </label>
                <input
                  id="tracking_number"
                  name="tracking_number"
                  defaultValue={dispatch.trackingNumber ?? ""}
                  className={inputClass}
                  disabled={readOnly}
                />
              </div>
              <div>
                <label className={labelClass} htmlFor="dispatch_date">
                  Dispatch date
                </label>
                <input
                  id="dispatch_date"
                  type="date"
                  name="dispatch_date"
                  defaultValue={dispatch.dispatchDate ?? ""}
                  className={inputClass}
                  disabled={readOnly}
                />
              </div>
              <div>
                <label className={labelClass} htmlFor="expected_delivery_date">
                  Expected delivery
                </label>
                <input
                  id="expected_delivery_date"
                  type="date"
                  name="expected_delivery_date"
                  defaultValue={dispatch.expectedDeliveryDate ?? ""}
                  className={inputClass}
                  disabled={readOnly}
                />
              </div>
              <div>
                <label className={labelClass} htmlFor="actual_delivery_date">
                  Delivered on
                </label>
                <input
                  id="actual_delivery_date"
                  type="date"
                  name="actual_delivery_date"
                  defaultValue={dispatch.actualDeliveryDate ?? ""}
                  className={inputClass}
                  disabled={readOnly}
                />
              </div>
              <div>
                <label className={labelClass} htmlFor="weight_kg">
                  Weight (kg)
                </label>
                <input
                  id="weight_kg"
                  name="weight_kg"
                  type="number"
                  step="0.1"
                  defaultValue={dispatch.weightKg ?? ""}
                  className={inputClass}
                  disabled={readOnly}
                />
              </div>
              <div>
                <label className={labelClass} htmlFor="freight_cost">
                  Freight cost (₹)
                </label>
                <input
                  id="freight_cost"
                  name="freight_cost"
                  type="number"
                  step="0.01"
                  defaultValue={dispatch.freightCost}
                  className={inputClass}
                  disabled={readOnly}
                />
              </div>
              <div className="sm:col-span-2">
                <label className={labelClass} htmlFor="remarks">
                  Remarks
                </label>
                <textarea
                  id="remarks"
                  name="remarks"
                  rows={3}
                  defaultValue={dispatch.remarks ?? ""}
                  className="w-full rounded-lg border border-ink-200 bg-white px-3 py-2 text-sm placeholder:text-ink-400 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
                  disabled={readOnly}
                />
              </div>
              <div className="sm:col-span-2">
                <button
                  type="submit"
                  disabled={readOnly}
                  className="inline-flex h-9 items-center gap-2 rounded-lg bg-brand-700 px-4 text-sm font-medium text-white hover:bg-brand-800 disabled:pointer-events-none disabled:opacity-50"
                >
                  <Save className="h-4 w-4" /> Save dispatch
                </button>
              </div>
            </form>
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader title="Consignee" />
            <dl className="px-5 py-2">
              <InfoRow label="Customer" value={dispatch.customerName} />
              <InfoRow label="City" value={dispatch.city} />
              <InfoRow label="Invoice" value={dispatch.invoiceNumber} />
              <InfoRow label="Parcels" value={`${dispatch.parcelsCount}`} />
              <InfoRow label="Weight" value={dispatch.weightKg ? `${dispatch.weightKg} kg` : "—"} />
              <InfoRow label="Freight" value={formatMoney(dispatch.freightCost)} />
            </dl>
          </Card>

          {invoice ? (
            <Card>
              <CardHeader title="Invoice summary" />
              <dl className="px-5 py-2">
                <InfoRow label="Invoice date" value={formatDate(invoice.invoiceDate)} />
                <InfoRow label="Invoice total" value={formatMoney(invoice.totalAmount)} />
                <InfoRow label="Received" value={formatMoney(invoice.receivedAmount)} />
                <InfoRow label="Balance" value={formatMoney(invoice.outstandingAmount)} />
                <InfoRow label="Payment" value={<StatusBadge status={invoice.paymentStatus} />} />
              </dl>
              <div className="border-t border-ink-100 px-5 py-3">
                <ButtonLink href={`/sales/${invoice.id}`} variant="secondary" size="sm" className="w-full">
                  Open invoice
                </ButtonLink>
              </div>
            </Card>
          ) : null}

          <Card>
            <CardHeader title="Courier details" />
            <div className="space-y-3 p-5">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
                  <Truck className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-xs font-medium text-ink-800">{dispatch.courierCompany || "No courier assigned"}</p>
                  <p className="font-mono text-[10px] text-ink-400">{dispatch.trackingNumber || "No tracking number"}</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <StatusBadge status={dispatch.packingStatus} kind="dispatch" />
                <StatusBadge status={dispatch.dispatchStatus} kind="dispatch" />
              </div>
              <p className="flex items-start gap-1.5 text-[10px] leading-relaxed text-ink-400">
                <Package className="mt-0.5 h-3 w-3 shrink-0" />
                Parcel and courier information is stored in the CRM and never written to Innoventry.
              </p>
              <Badge tone="brand">CRM-owned record</Badge>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
