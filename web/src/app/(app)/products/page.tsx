import Link from "next/link";
import { AlertTriangle, Download, Package, Search, TrendingUp } from "lucide-react";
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
import { getProductCategories, listProducts } from "@/lib/data";
import { formatMoney, formatNumber, formatQty } from "@/lib/format";
import { cn } from "@/lib/utils";

export const metadata = { title: "Products" };

export default async function ProductsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; category?: string; status?: string; sort?: string; page?: string }>;
}) {
  const params = await searchParams;
  const page = Number(params.page ?? 1) || 1;
  const [result, categories] = await Promise.all([
    listProducts({
      q: params.q,
      category: params.category,
      status: params.status,
      sort: params.sort,
      page,
      pageSize: 25,
    }),
    getProductCategories(),
  ]);
  const lowStock = result.items.filter((p) => p.stock > 0 && p.stock <= p.reorderLevel).length;
  const outOfStock = result.items.filter((p) => p.stock <= 0).length;

  return (
    <div>
      <PageHeader
        eyebrow="Catalogue"
        title="Products"
        description="Wholesale pricing, stock snapshot and sales performance for the imported catalogue."
        actions={
          <ButtonLink href="/products?status=low" variant="secondary">
            <AlertTriangle className="h-4 w-4" /> Reorder list
          </ButtonLink>
        }
      />

      <div className="mb-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="p-4">
          <p className="text-[11px] text-ink-500">Products</p>
          <p className="tabular mt-1 text-xl font-semibold text-ink-900">{result.total}</p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] text-ink-500">Low stock on page</p>
          <p className="tabular mt-1 text-xl font-semibold text-amber-600">{lowStock}</p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] text-ink-500">Out of stock on page</p>
          <p className="tabular mt-1 text-xl font-semibold text-rose-600">{outOfStock}</p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] text-ink-500">Categories</p>
          <p className="tabular mt-1 text-xl font-semibold text-ink-900">{categories.length}</p>
        </Card>
      </div>

      <Card>
        <form className="flex flex-wrap items-end gap-2 border-b border-ink-100 px-4 py-3" action="/products">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
            <input
              name="q"
              defaultValue={params.q}
              placeholder="Search product, SKU or brand…"
              className={cn(inputClass, "pl-9")}
            />
          </div>
          <select name="category" defaultValue={params.category ?? ""} className={cn(selectClass, "w-auto min-w-[160px]")}>
            <option value="">All categories</option>
            {categories.map((category) => (
              <option key={category} value={category}>
                {category}
              </option>
            ))}
          </select>
          <select name="status" defaultValue={params.status ?? ""} className={cn(selectClass, "w-auto min-w-[140px]")}>
            <option value="">All stock</option>
            <option value="low">Low stock</option>
            <option value="out">Out of stock</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
          <select name="sort" defaultValue={params.sort ?? ""} className={cn(selectClass, "w-auto min-w-[150px]")}>
            <option value="">Name (A–Z)</option>
            <option value="revenue">Best selling</option>
            <option value="stock">Lowest stock</option>
          </select>
          <button type="submit" className="h-9 rounded-lg bg-ink-900 px-4 text-xs font-medium text-white hover:bg-ink-800">
            Filter
          </button>
        </form>

        {result.items.length === 0 ? (
          <EmptyState icon={Package} title="No products match" description="Try a different search or category." />
        ) : (
          <TableShell>
            <thead className="bg-ink-50/70">
              <tr>
                <th className={thClass}>Product</th>
                <th className={thClass}>Category</th>
                <th className={cn(thClass, "text-right")}>Purchase</th>
                <th className={cn(thClass, "text-right")}>Wholesale</th>
                <th className={cn(thClass, "text-right")}>MRP</th>
                <th className={cn(thClass, "text-right")}>Stock</th>
                <th className={cn(thClass, "text-right")}>Sold</th>
                <th className={cn(thClass, "text-right")}>Revenue</th>
                <th className={thClass}>Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ink-100">
              {result.items.map((product) => {
                const low = product.stock > 0 && product.stock <= product.reorderLevel;
                const out = product.stock <= 0;
                const margin =
                  product.wholesaleRate > 0 && product.purchaseRate > 0
                    ? ((product.wholesaleRate - product.purchaseRate) / product.wholesaleRate) * 100
                    : null;
                return (
                  <tr key={product.id} className="hover:bg-ink-50/60">
                    <td className={tdClass}>
                      <p className="max-w-[220px] truncate text-xs font-medium text-ink-900">{product.name}</p>
                      <p className="font-mono text-[10px] text-ink-400">
                        {product.sku || "—"} · {product.brand || "No brand"}
                      </p>
                    </td>
                    <td className={tdClass}>
                      <Badge tone="neutral">{product.category || "General"}</Badge>
                      <span className="ml-1.5 text-[10px] text-ink-400">{product.unit}</span>
                    </td>
                    <td className={cn(tdClass, "tabular text-right text-xs text-ink-500")}>
                      {product.purchaseRate ? formatMoney(product.purchaseRate, true) : "—"}
                    </td>
                    <td className={cn(tdClass, "tabular text-right text-xs font-medium")}>
                      {formatMoney(product.wholesaleRate, true)}
                      {margin != null ? (
                        <span className="block text-[10px] font-normal text-emerald-600">{margin.toFixed(0)}% margin</span>
                      ) : null}
                    </td>
                    <td className={cn(tdClass, "tabular text-right text-xs text-ink-500")}>
                      {product.mrp ? formatMoney(product.mrp, true) : "—"}
                    </td>
                    <td className={cn(tdClass, "tabular text-right text-xs")}>
                      <span className={cn("font-semibold", out ? "text-rose-600" : low ? "text-amber-600" : "text-ink-800")}>
                        {formatQty(product.stock)}
                      </span>
                      <span className="block text-[10px] text-ink-400">reorder {formatQty(product.reorderLevel)}</span>
                    </td>
                    <td className={cn(tdClass, "tabular text-right text-xs text-ink-500")}>
                      {formatNumber(product.quantitySold)}
                    </td>
                    <td className={cn(tdClass, "tabular text-right text-xs font-medium")}>
                      {product.revenue ? formatMoney(product.revenue) : "—"}
                    </td>
                    <td className={tdClass}>
                      {out ? (
                        <Badge tone="danger" dot>
                          Out
                        </Badge>
                      ) : low ? (
                        <Badge tone="warning" dot>
                          Low
                        </Badge>
                      ) : (
                        <Badge tone="success" dot>
                          Healthy
                        </Badge>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </TableShell>
        )}
        <Pagination
          page={result.page}
          pageCount={result.pageCount}
          total={result.total}
          pageSize={result.pageSize}
          basePath="/products"
          params={params}
        />
      </Card>

      <div className="mt-4 flex flex-wrap items-center gap-2 text-[10px] text-ink-400">
        <Download className="h-3 w-3" /> Stock is a snapshot from the last verified backup, not a live godown count.
        <TrendingUp className="ml-2 h-3 w-3" /> Revenue is calculated from imported invoice lines.
      </div>
    </div>
  );
}
