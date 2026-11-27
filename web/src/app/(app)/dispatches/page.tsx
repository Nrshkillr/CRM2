import Link from "next/link";
import { ArrowRight, MapPin, Package, Search, Truck } from "lucide-react";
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
import { getDispatchSummary, listDispatches } from "@/lib/data";
import { formatDate, formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";

export const metadata = { title: "Dispatch & parcels" };

const FILTERS = [
  { key: "all", label: "All" },
  { key: "pending", label: "To dispatch" },
  { key: "in_transit", label: "In transit" },
  { key: "delivered", label: "Delivered" },
  { key: "failed", label: "Failed / returned" },
];

export default async function DispatchesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; page?: string }>;
}) {
  const params = await searchParams;
  const page = Number(params.page ?? 1) || 1;
  const [summary, result] = await Promise.all([
    getDispatchSummary(),
    listDispatches({ q: params.q, status: params.status, page, pageSize: 20 }),
  ]);

  return (
    <div>
      <PageHeader
        eyebrow="Operations"
        title="Dispatch & parcels"
        description="Packing, courier handover and delivery tracking for every invoice. Dispatch data lives only in the CRM."
        actions={
          <ButtonLink href="/sales?status=paid" variant="secondary">
            <Package className="h-4 w-4" /> Ready-to-pack invoices
          </ButtonLink>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: "Awaiting packing", value: summary.notPacked, tone: "text-ink-900", icon: Package },
          { label: "Packed / ready", value: summary.packed, tone: "text-sky-700", icon: Package },
          { label: "In transit", value: summary.inTransit, tone: "text-amber-700", icon: Truck },
          { label: "Delivered", value: summary.delivered, tone: "text-emerald-700", icon: MapPin },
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
        <div className="flex flex-wrap items-center gap-1.5 border-b border-ink-100 px-4 py-3">
          {FILTERS.map((filter) => {
            const search = new URLSearchParams();
            if (params.q) search.set("q", params.q);
            if (filter.key !== "all") search.set("status", filter.key);
            return (
              <Link
                key={filter.key}
                href={`/dispatches?${search.toString()}`}
                className={cn(
                  "rounded-full px-2.5 py-1 text-[11px] font-medium",
                  (params.status ?? "all") === filter.key
                    ? "bg-brand-700 text-white"
                    : "bg-ink-100 text-ink-600 hover:bg-ink-200",
                )}
              >
                {filter.label}
              </Link>
            );
          })}
          <form className="ml-auto flex gap-2" action="/dispatches">
            {params.status ? <input type="hidden" name="status" value={params.status} /> : null}
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
              <input
                name="q"
                defaultValue={params.q}
                placeholder="Invoice, customer, tracking…"
                className={cn(inputClass, "w-[240px] pl-9")}
              />
            </div>
            <button type="submit" className="h-9 rounded-lg bg-ink-900 px-3 text-xs font-medium text-white hover:bg-ink-800">
              Search
            </button>
          </form>
        </div>

        {result.items.length === 0 ? (
          <EmptyState
            icon={Truck}
            title="No dispatches match"
            description="Create dispatch records from a paid invoice, or clear the filters."
          />
        ) : (
          <TableShell>
            <thead className="bg-ink-50/70">
              <tr>
                <th className={thClass}>Invoice</th>
                <th className={thClass}>Customer</th>
                <th className={thClass}>Courier</th>
                <th className={thClass}>Tracking</th>
                <th className={thClass}>Packing</th>
                <th className={thClass}>Dispatch</th>
                <th className={thClass}>Expected</th>
                <th className={cn(thClass, "text-right")}>Freight</th>
                <th className={thClass} />
              </tr>
            </thead>
            <tbody className="divide-y divide-ink-100">
              {result.items.map((dispatch) => (
                <tr key={dispatch.id} className="hover:bg-ink-50/60">
                  <td className={tdClass}>
                    <Link href={`/dispatches/${dispatch.id}`} className="text-xs font-semibold text-brand-700">
                      {dispatch.invoiceNumber}
                    </Link>
                    <p className="text-[10px] text-ink-400">{dispatch.parcelsCount} parcel(s)</p>
                  </td>
                  <td className={tdClass}>
                    <p className="max-w-[170px] truncate text-xs font-medium text-ink-800">{dispatch.customerName}</p>
                    <p className="text-[10px] text-ink-400">{dispatch.city || "—"}</p>
                  </td>
                  <td className={cn(tdClass, "text-xs")}>
                    {dispatch.courierCompany || <span className="text-ink-400">Not assigned</span>}
                  </td>
                  <td className={cn(tdClass, "font-mono text-[10px] text-ink-600")}>
                    {dispatch.trackingNumber || "—"}
                  </td>
                  <td className={tdClass}>
                    <StatusBadge status={dispatch.packingStatus} kind="dispatch" />
                  </td>
                  <td className={tdClass}>
                    <StatusBadge status={dispatch.dispatchStatus} kind="dispatch" />
                  </td>
                  <td className={cn(tdClass, "text-xs text-ink-500")}>
                    {formatDate(dispatch.expectedDeliveryDate)}
                  </td>
                  <td className={cn(tdClass, "tabular text-right text-xs")}>{formatMoney(dispatch.freightCost)}</td>
                  <td className={cn(tdClass, "text-right")}>
                    <Link href={`/dispatches/${dispatch.id}`} className="inline-flex text-ink-400 hover:text-brand-700">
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
          basePath="/dispatches"
          params={params}
        />
      </Card>

      <div className="mt-4 grid gap-4 sm:grid-cols-3">
        <Card className="p-4">
          <p className="text-[11px] font-semibold text-ink-700">Courier handover</p>
          <p className="mt-1 text-[11px] leading-relaxed text-ink-500">
            Assign a courier and tracking number when the parcel leaves the godown.
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] font-semibold text-ink-700">Failed deliveries</p>
          <p className="mt-1 text-[11px] leading-relaxed text-ink-500">
            {summary.failed} shipments are marked failed or returned. Create a follow-up from the reminder queue.
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] font-semibold text-ink-700">Source-safe</p>
          <p className="mt-1 text-[11px] leading-relaxed text-ink-500">
            Dispatch and courier fields never write back to Innoventry. The billing record stays untouched.
          </p>
        </Card>
      </div>
    </div>
  );
}
