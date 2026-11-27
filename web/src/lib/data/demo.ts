import raw from "@/data/demo.json";
import type {
  AgeingBucket,
  Customer,
  CustomerDetail,
  CustomerStats,
  DashboardData,
  Dispatch,
  Expense,
  FollowUp,
  Invoice,
  LedgerEntry,
  MonthlyPoint,
  NotificationLog,
  OrgSettings,
  Page,
  Payment,
  Product,
  PurchaseInvoice,
  Reminder,
  ReportData,
  SalesReturn,
  SessionUser,
  Supplier,
  SupplierPayment,
  SyncEntry,
} from "./types";

// The demo dataset is a deterministic snapshot.  Keeping a fixed "today" makes
// ageing, overdue counts and charts stable in screenshots and tests.
export const DEMO_TODAY = new Date("2026-11-26T00:00:00Z");

type RawInvoice = Omit<Invoice, "customerMobile" | "customerCity" | "daysOverdue"> & {
  items: Invoice["items"];
  payments: Payment[];
};

const data = raw as unknown as {
  generatedAt: string;
  company: Omit<OrgSettings, "companyName"> & { name: string };
  customers: Customer[];
  products: Product[];
  invoices: RawInvoice[];
  suppliers: Supplier[];
  purchaseInvoices: PurchaseInvoice[];
  supplierPayments: SupplierPayment[];
  salesReturns: SalesReturn[];
  dispatches: Dispatch[];
  reminders: Reminder[];
  expenses: Expense[];
  followUps: FollowUp[];
  notifications: NotificationLog[];
  syncHistory: SyncEntry[];
};

const customerById = new Map(data.customers.map((c) => [c.id, c]));

const invoices: Invoice[] = data.invoices.map((inv) => {
  const customer = customerById.get(inv.customerId);
  const due = inv.dueDate ?? inv.invoiceDate;
  const days = Math.max(0, Math.floor((DEMO_TODAY.getTime() - new Date(due + "T00:00:00Z").getTime()) / 86400000));
  return {
    ...inv,
    customerId: customer ? inv.customerId : "",
    customerName: customer?.name ?? inv.customerName,
    customerMobile: customer?.mobile,
    customerCity: customer?.city,
    daysOverdue: inv.outstandingAmount > 0 ? days : 0,
    items: inv.items ?? [],
    payments: inv.payments ?? [],
  };
});

const invoiceById = new Map(invoices.map((i) => [i.id, i]));

const customerStats = new Map<string, CustomerStats>();
for (const customer of data.customers) {
  customerStats.set(customer.id, {
    invoiceCount: 0,
    totalSales: 0,
    received: 0,
    outstanding: 0,
    overdue: 0,
  });
}
for (const inv of invoices) {
  const stats = customerStats.get(inv.customerId);
  if (!stats) continue;
  stats.invoiceCount += 1;
  stats.totalSales += inv.totalAmount;
  stats.received += inv.receivedAmount;
  stats.outstanding += inv.outstandingAmount;
  if (inv.daysOverdue && inv.daysOverdue > 0) stats.overdue += inv.outstandingAmount;
  if (!stats.lastInvoiceDate || inv.invoiceDate > stats.lastInvoiceDate) stats.lastInvoiceDate = inv.invoiceDate;
  if (!stats.firstInvoiceDate || inv.invoiceDate < stats.firstInvoiceDate) stats.firstInvoiceDate = inv.invoiceDate;
}

const productById = new Map(data.products.map((p) => [p.id, p]));
const productPerformance = new Map<string, { quantity: number; revenue: number }>();
for (const inv of invoices) {
  if (inv.isCancelled) continue;
  for (const item of inv.items) {
    if (!item.productId) continue;
    const perf = productPerformance.get(item.productId) ?? { quantity: 0, revenue: 0 };
    perf.quantity += item.quantity;
    perf.revenue += item.totalAmount;
    productPerformance.set(item.productId, perf);
  }
}

const products: Product[] = data.products.map((p) => ({
  ...p,
  quantitySold: productPerformance.get(p.id)?.quantity ?? 0,
  revenue: productPerformance.get(p.id)?.revenue ?? 0,
}));

const supplierStats = new Map<string, { outstanding: number; count: number; last?: string }>();
for (const purchase of data.purchaseInvoices) {
  const stat = supplierStats.get(purchase.supplierId) ?? { outstanding: 0, count: 0 };
  stat.outstanding += purchase.outstandingAmount;
  stat.count += 1;
  if (!stat.last || purchase.purchaseDate > stat.last) stat.last = purchase.purchaseDate;
  supplierStats.set(purchase.supplierId, stat);
}
const suppliers: Supplier[] = data.suppliers.map((s) => ({
  ...s,
  outstanding: supplierStats.get(s.id)?.outstanding ?? s.openingBalance,
  purchaseCount: supplierStats.get(s.id)?.count ?? 0,
  lastPurchaseDate: supplierStats.get(s.id)?.last,
}));

function paginate<T>(items: T[], page = 1, pageSize = 20): Page<T> {
  const total = items.length;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(Math.max(1, page), pageCount);
  const start = (safePage - 1) * pageSize;
  return {
    items: items.slice(start, start + pageSize),
    total,
    page: safePage,
    pageSize,
    pageCount,
  };
}

function matches(value: string | undefined | null, query: string): boolean {
  return (value ?? "").toLowerCase().includes(query);
}

function monthKey(value: string): string {
  return value.slice(0, 7);
}

const company: OrgSettings = { ...data.company, companyName: data.company.name };

export const demoCompany = company;

export const demoUser: SessionUser = {
  id: "demo-user",
  email: "owner@example.com",
  fullName: "Arun Kumar",
  role: "owner",
  orgName: company.companyName,
};

export function isDemoMode(): boolean {
  return true;
}

// ------------------------------------------------------------------ customers
export function listCustomers(params: {
  q?: string;
  page?: number;
  pageSize?: number;
  status?: string;
  sort?: string;
}): Page<Customer & { stats: CustomerStats }> {
  const q = (params.q ?? "").trim().toLowerCase();
  let rows = data.customers.map((c) => ({ ...c, stats: customerStats.get(c.id)! }));
  if (q) {
    rows = rows.filter(
      (c) =>
        matches(c.name, q) ||
        matches(c.mobile, q) ||
        matches(c.gstin, q) ||
        matches(c.city, q) ||
        matches(c.contactPerson, q),
    );
  }
  if (params.status === "active") rows = rows.filter((c) => c.isActive);
  if (params.status === "inactive") rows = rows.filter((c) => !c.isActive);
  if (params.status === "outstanding") rows = rows.filter((c) => c.stats.outstanding > 0);
  if (params.status === "overdue") rows = rows.filter((c) => c.stats.overdue > 0);
  switch (params.sort) {
    case "sales":
      rows.sort((a, b) => b.stats.totalSales - a.stats.totalSales);
      break;
    case "outstanding":
      rows.sort((a, b) => b.stats.outstanding - a.stats.outstanding);
      break;
    case "recent":
      rows.sort((a, b) => (b.stats.lastInvoiceDate ?? "").localeCompare(a.stats.lastInvoiceDate ?? ""));
      break;
    default:
      rows.sort((a, b) => a.name.localeCompare(b.name));
  }
  return paginate(rows, params.page, params.pageSize ?? 20);
}

export function getCustomer(id: string): CustomerDetail | null {
  const customer = customerById.get(id);
  if (!customer) return null;
  const customerInvoices = invoices
    .filter((inv) => inv.customerId === id)
    .sort((a, b) => b.invoiceDate.localeCompare(a.invoiceDate));
  const payments = customerInvoices
    .flatMap((inv) => inv.payments)
    .sort((a, b) => b.paymentDate.localeCompare(a.paymentDate));
  const entries: Omit<LedgerEntry, "balance">[] = [];
  if (customer.openingBalance !== 0) {
    entries.push({
      date: data.company.booksFrom ?? "2022-01-01",
      type: "opening",
      description: "Opening balance",
      debit: customer.openingBalance,
      credit: 0,
    });
  }
  for (const inv of [...customerInvoices].reverse()) {
    entries.push({
      date: inv.invoiceDate,
      type: "invoice",
      description: `Invoice ${inv.invoiceNumber}`,
      reference: inv.invoiceNumber,
      debit: inv.totalAmount,
      credit: 0,
    });
    for (const payment of inv.payments) {
      entries.push({
        date: payment.paymentDate,
        type: "payment",
        description: `Payment${payment.paymentMode ? ` (${payment.paymentMode})` : ""}`,
        reference: payment.reference,
        debit: 0,
        credit: payment.amount,
      });
    }
  }
  entries.sort((a, b) => a.date.localeCompare(b.date));
  let balance = 0;
  const ledger: LedgerEntry[] = entries.map((entry) => {
    balance += entry.debit - entry.credit;
    return { ...entry, balance };
  });
  return {
    customer,
    stats: customerStats.get(id)!,
    invoices: customerInvoices,
    payments,
    ledger,
    addresses: customer.billingAddress
      ? [
          {
            label: "Billing",
            line: customer.billingAddress,
            city: customer.city,
            state: customer.state,
            pincode: customer.pincode,
            isDefault: true,
          },
        ]
      : [],
  };
}

// ------------------------------------------------------------------ products
export function listProducts(params: {
  q?: string;
  page?: number;
  pageSize?: number;
  category?: string;
  status?: string;
  sort?: string;
}): Page<Product> {
  const q = (params.q ?? "").trim().toLowerCase();
  let rows = products;
  if (q) rows = rows.filter((p) => matches(p.name, q) || matches(p.sku, q) || matches(p.brand, q));
  if (params.category) rows = rows.filter((p) => p.category === params.category);
  if (params.status === "active") rows = rows.filter((p) => p.isActive);
  if (params.status === "inactive") rows = rows.filter((p) => !p.isActive);
  if (params.status === "low") rows = rows.filter((p) => p.stock > 0 && p.stock <= p.reorderLevel);
  if (params.status === "out") rows = rows.filter((p) => p.stock <= 0);
  switch (params.sort) {
    case "revenue":
      rows = [...rows].sort((a, b) => (b.revenue ?? 0) - (a.revenue ?? 0));
      break;
    case "stock":
      rows = [...rows].sort((a, b) => a.stock - b.stock);
      break;
    default:
      rows = [...rows].sort((a, b) => a.name.localeCompare(b.name));
  }
  return paginate(rows, params.page, params.pageSize ?? 20);
}

export function getProductCategories(): string[] {
  return [...new Set(products.map((p) => p.category).filter(Boolean))].sort();
}

// ------------------------------------------------------------------ invoices
export function listInvoices(params: {
  q?: string;
  page?: number;
  pageSize?: number;
  status?: string;
  from?: string;
  to?: string;
  customerId?: string;
  sort?: string;
}): Page<Invoice> {
  const q = (params.q ?? "").trim().toLowerCase();
  let rows = invoices;
  if (q) {
    rows = rows.filter(
      (i) =>
        matches(i.invoiceNumber, q) ||
        matches(i.customerName, q) ||
        matches(i.customerMobile, q),
    );
  }
  if (params.customerId) rows = rows.filter((i) => i.customerId === params.customerId);
  switch (params.status) {
    case "unpaid":
      rows = rows.filter((i) => i.paymentStatus === "unpaid" && !i.isCancelled);
      break;
    case "partial":
      rows = rows.filter((i) => i.paymentStatus === "partial");
      break;
    case "paid":
      rows = rows.filter((i) => i.paymentStatus === "paid");
      break;
    case "overdue":
      rows = rows.filter((i) => i.outstandingAmount > 0 && (i.daysOverdue ?? 0) > 0 && !i.isCancelled);
      break;
    case "cancelled":
      rows = rows.filter((i) => i.isCancelled);
      break;
  }
  if (params.from) rows = rows.filter((i) => i.invoiceDate >= params.from!);
  if (params.to) rows = rows.filter((i) => i.invoiceDate <= params.to!);
  switch (params.sort) {
    case "amount":
      rows = [...rows].sort((a, b) => b.totalAmount - a.totalAmount);
      break;
    case "outstanding":
      rows = [...rows].sort((a, b) => b.outstandingAmount - a.outstandingAmount);
      break;
    default:
      rows = [...rows].sort((a, b) => b.invoiceDate.localeCompare(a.invoiceDate) || b.invoiceNumber.localeCompare(a.invoiceNumber));
  }
  return paginate(rows, params.page, params.pageSize ?? 20);
}

export function getInvoice(id: string): Invoice | null {
  return invoiceById.get(id) ?? null;
}

// ------------------------------------------------------------------ dispatch
export function listDispatches(params: {
  q?: string;
  page?: number;
  pageSize?: number;
  status?: string;
}): Page<Dispatch> {  const q = (params.q ?? "").trim().toLowerCase();
  let rows = [...data.dispatches].sort((a, b) =>
    (b.dispatchDate ?? "").localeCompare(a.dispatchDate ?? ""),
  );
  if (q) {
    rows = rows.filter(
      (d) =>
        matches(d.invoiceNumber, q) ||
        matches(d.customerName, q) ||
        matches(d.trackingNumber ?? "", q) ||
        matches(d.courierCompany ?? "", q),
    );
  }
  if (params.status === "pending") {
    rows = rows.filter((d) => ["not_dispatched", "ready"].includes(d.dispatchStatus));
  } else if (params.status === "in_transit") {
    rows = rows.filter((d) => ["dispatched", "in_transit"].includes(d.dispatchStatus));
  } else if (params.status && params.status !== "all") {
    rows = rows.filter((d) => d.dispatchStatus === params.status);
  }
  return paginate(rows, params.page, params.pageSize ?? 20);
}

export function getDispatchSummary() {
  const summary = { notPacked: 0, packed: 0, inTransit: 0, delivered: 0, failed: 0 };
  for (const d of data.dispatches) {
    if (d.packingStatus === "not_packed") summary.notPacked += 1;
    if (d.packingStatus === "packed") summary.packed += 1;
    if (["dispatched", "in_transit"].includes(d.dispatchStatus)) summary.inTransit += 1;
    if (d.dispatchStatus === "delivered") summary.delivered += 1;
    if (["failed", "returned"].includes(d.dispatchStatus)) summary.failed += 1;
  }
  return summary;
}

export function getDispatch(id: string): Dispatch | null {
  return data.dispatches.find((d) => d.id === id) ?? null;
}

// ------------------------------------------------------------------ reminders
export function listReminders(params: {
  status?: string;
  type?: string;
  page?: number;
  pageSize?: number;
}): Page<Reminder> {
  let rows = [...data.reminders];
  if (params.status && params.status !== "all") rows = rows.filter((r) => r.status === params.status);
  if (params.type && params.type !== "all") rows = rows.filter((r) => r.type === params.type);
  const priorityRank = { urgent: 0, high: 1, normal: 2, low: 3 } as const;
  rows.sort((a, b) => {
    if (a.status !== b.status) return a.status === "pending" ? -1 : 1;
    if (a.dueAt !== b.dueAt) return a.dueAt.localeCompare(b.dueAt);
    return priorityRank[a.priority] - priorityRank[b.priority];
  });
  return paginate(rows, params.page, params.pageSize ?? 30);
}

export function listFollowUps(params: { status?: string } = {}): FollowUp[] {
  let rows = [...data.followUps];
  if (params.status && params.status !== "all") rows = rows.filter((f) => f.status === params.status);
  return rows.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
}

// ------------------------------------------------------------------ expenses
export function listExpenses(params: {
  q?: string;
  category?: string;
  from?: string;
  to?: string;
  page?: number;
  pageSize?: number;
}): Page<Expense> {
  let rows = [...data.expenses].sort((a, b) => b.expenseDate.localeCompare(a.expenseDate));
  const q = (params.q ?? "").trim().toLowerCase();
  if (q) rows = rows.filter((e) => matches(e.vendor, q) || matches(e.reference, q) || matches(e.notes, q));
  if (params.category && params.category !== "all") rows = rows.filter((e) => e.category === params.category);
  if (params.from) rows = rows.filter((e) => e.expenseDate >= params.from!);
  if (params.to) rows = rows.filter((e) => e.expenseDate <= params.to!);
  return paginate(rows, params.page, params.pageSize ?? 25);
}

export function getExpenseSummary() {
  const byCategory = new Map<string, number>();
  let total = 0;
  let monthTotal = 0;
  for (const e of data.expenses) {
    total += e.amount;
    byCategory.set(e.category, (byCategory.get(e.category) ?? 0) + e.amount);
    if (monthKey(e.expenseDate) === "2026-11") monthTotal += e.amount;
  }
  return {
    total,
    monthTotal,
    byCategory: [...byCategory.entries()]
      .map(([category, amount]) => ({ category, amount }))
      .sort((a, b) => b.amount - a.amount),
  };
}

// ------------------------------------------------------------------ suppliers
export function listSuppliers(): Supplier[] {
  return suppliers;
}

export function listPurchases(params: { q?: string; page?: number; pageSize?: number }): Page<PurchaseInvoice> {
  let rows = [...data.purchaseInvoices].sort((a, b) => b.purchaseDate.localeCompare(a.purchaseDate));
  const q = (params.q ?? "").trim().toLowerCase();
  if (q) rows = rows.filter((p) => matches(p.purchaseNumber, q) || matches(p.supplierName, q));
  return paginate(rows, params.page, params.pageSize ?? 20);
}

export function listSupplierPayments(): SupplierPayment[] {
  return [...data.supplierPayments].sort((a, b) => b.paymentDate.localeCompare(a.paymentDate));
}

export function listReturns(): SalesReturn[] {
  return [...data.salesReturns].sort((a, b) => b.returnDate.localeCompare(a.returnDate));
}

export function listNotifications(): NotificationLog[] {
  return [...data.notifications].sort((a, b) => b.sentAt.localeCompare(a.sentAt));
}

export function listSyncHistory(): SyncEntry[] {
  return data.syncHistory;
}

export function getSettings(): OrgSettings {
  return company;
}

// ------------------------------------------------------------------ reports
export function getMonthlySeries(months = 12): MonthlyPoint[] {
  const points: MonthlyPoint[] = [];
  const end = new Date(Date.UTC(2026, 10, 1));
  for (let offset = months - 1; offset >= 0; offset -= 1) {
    const date = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() - offset, 1));
    const key = date.toISOString().slice(0, 7);
    points.push({
      month: key,
      label: date.toLocaleDateString("en-IN", { month: "short", year: "2-digit", timeZone: "UTC" }),
      sales: 0,
      collected: 0,
      invoices: 0,
    });
  }
  const byMonth = new Map(points.map((p) => [p.month, p]));
  for (const inv of invoices) {
    const point = byMonth.get(monthKey(inv.invoiceDate));
    if (!point || inv.isCancelled) continue;
    point.sales += inv.totalAmount;
    point.collected += inv.receivedAmount;
    point.invoices += 1;
  }
  return points;
}

export function getAgeing(): AgeingBucket[] {
  const buckets: Record<string, AgeingBucket> = {
    current: { bucket: "current", amount: 0, invoices: 0 },
    "1-30": { bucket: "1-30", amount: 0, invoices: 0 },
    "31-60": { bucket: "31-60", amount: 0, invoices: 0 },
    "61-90": { bucket: "61-90", amount: 0, invoices: 0 },
    "90+": { bucket: "90+", amount: 0, invoices: 0 },
  };
  for (const inv of invoices) {
    if (inv.outstandingAmount <= 0 || inv.isCancelled) continue;
    const days = inv.daysOverdue ?? 0;
    const bucket = days <= 0 ? "current" : days <= 30 ? "1-30" : days <= 60 ? "31-60" : days <= 90 ? "61-90" : "90+";
    buckets[bucket].amount += inv.outstandingAmount;
    buckets[bucket].invoices += 1;
  }
  return Object.values(buckets);
}

export function getTopCustomers(limit = 8) {
  return [...customerStats.entries()]
    .map(([id, stats]) => ({
      id,
      name: customerById.get(id)?.name ?? "Unknown",
      city: customerById.get(id)?.city ?? "",
      sales: stats.totalSales,
      outstanding: stats.outstanding,
      invoices: stats.invoiceCount,
    }))
    .filter((c) => c.invoices > 0)
    .sort((a, b) => b.sales - a.sales)
    .slice(0, limit);
}

export function getTopProducts(limit = 8) {
  return products
    .filter((p) => (p.quantitySold ?? 0) > 0)
    .sort((a, b) => (b.revenue ?? 0) - (a.revenue ?? 0))
    .slice(0, limit)
    .map((p) => ({
      id: p.id,
      name: p.name,
      sku: p.sku,
      quantity: p.quantitySold ?? 0,
      revenue: p.revenue ?? 0,
    }));
}

export function getDashboard(): DashboardData {
  const month = "2026-11";
  const previous = "2026-10";
  let monthSales = 0;
  let monthCollected = 0;
  let monthInvoices = 0;
  let previousMonthSales = 0;
  let totalReceivables = 0;
  let overdueAmount = 0;
  let overdueInvoices = 0;

  for (const inv of invoices) {
    if (inv.isCancelled) continue;
    const key = monthKey(inv.invoiceDate);
    if (key === month) {
      monthSales += inv.totalAmount;
      monthCollected += inv.receivedAmount;
      monthInvoices += 1;
    }
    if (key === previous) previousMonthSales += inv.totalAmount;
    if (inv.outstandingAmount > 0) {
      totalReceivables += inv.outstandingAmount;
      if ((inv.daysOverdue ?? 0) > 0) {
        overdueAmount += inv.outstandingAmount;
        overdueInvoices += 1;
      }
    }
  }

  const lowStock = products.filter((p) => p.stock <= p.reorderLevel).length;
  const pendingReminders = data.reminders.filter((r) => r.status === "pending").length;
  const recentPayments = invoices
    .flatMap((inv) => inv.payments.map((p) => ({ ...p, customerName: inv.customerName })))
    .sort((a, b) => b.paymentDate.localeCompare(a.paymentDate))
    .slice(0, 6);

  return {
    kpis: {
      monthSales,
      previousMonthSales,
      monthCollected,
      monthInvoices,
      totalReceivables,
      overdueAmount,
      overdueInvoices,
      activeCustomers: data.customers.filter((c) => c.isActive).length,
      activeProducts: products.filter((p) => p.isActive).length,
      pendingReminders,
      lowStock,
      openDispatches: getDispatchSummary().notPacked + getDispatchSummary().packed,
    },
    trend: getMonthlySeries(12),
    ageing: getAgeing(),
    recentInvoices: [...invoices]
      .sort((a, b) => b.invoiceDate.localeCompare(a.invoiceDate))
      .slice(0, 8),
    topCustomers: getTopCustomers(6),
    topProducts: getTopProducts(6),
    upcomingReminders: data.reminders
      .filter((r) => r.status === "pending")
      .sort((a, b) => a.dueAt.localeCompare(b.dueAt))
      .slice(0, 5),
    recentPayments,
    dispatchSummary: getDispatchSummary(),
    sync: data.syncHistory[0] ?? null,
  };
}

export function getReports(): ReportData {
  const monthly = getMonthlySeries(24);
  const ageing = getAgeing();
  const categoryMap = new Map<string, { revenue: number; quantity: number }>();
  for (const inv of invoices) {
    if (inv.isCancelled) continue;
    for (const item of inv.items) {
      const category = productById.get(item.productId)?.category || "Uncategorised";
      const agg = categoryMap.get(category) ?? { revenue: 0, quantity: 0 };
      agg.revenue += item.totalAmount;
      agg.quantity += item.quantity;
      categoryMap.set(category, agg);
    }
  }
  const modeMap = new Map<string, { amount: number; count: number }>();
  for (const inv of invoices) {
    for (const payment of inv.payments) {
      const mode = payment.paymentMode || "Other";
      const agg = modeMap.get(mode) ?? { amount: 0, count: 0 };
      agg.amount += payment.amount;
      agg.count += 1;
      modeMap.set(mode, agg);
    }
  }
  const valid = invoices.filter((i) => !i.isCancelled);
  const sales = valid.reduce((sum, i) => sum + i.totalAmount, 0);
  const collected = valid.reduce((sum, i) => sum + i.receivedAmount, 0);
  return {
    monthly,
    topCustomers: getTopCustomers(10),
    topProducts: getTopProducts(10),
    ageing,
    categorySales: [...categoryMap.entries()]
      .map(([category, agg]) => ({ category, ...agg }))
      .sort((a, b) => b.revenue - a.revenue),
    paymentModes: [...modeMap.entries()]
      .map(([mode, agg]) => ({ mode, ...agg }))
      .sort((a, b) => b.amount - a.amount),
    totals: {
      sales,
      collected,
      outstanding: totalOutstanding(),
      invoices: valid.length,
      customers: data.customers.length,
      products: products.length,
      averageInvoice: valid.length ? sales / valid.length : 0,
    },
  };
}

function totalOutstanding(): number {
  return invoices.reduce((sum, inv) => sum + (inv.isCancelled ? 0 : inv.outstandingAmount), 0);
}

export function getReceivableInvoices(params: {
  q?: string;
  bucket?: string;
  page?: number;
  pageSize?: number;
}): Page<Invoice> {
  let rows = invoices.filter((inv) => inv.outstandingAmount > 0 && !inv.isCancelled);
  const q = (params.q ?? "").trim().toLowerCase();
  if (q) rows = rows.filter((i) => matches(i.invoiceNumber, q) || matches(i.customerName, q));
  if (params.bucket && params.bucket !== "all") {
    rows = rows.filter((inv) => {
      const days = inv.daysOverdue ?? 0;
      const bucket = days <= 0 ? "current" : days <= 30 ? "1-30" : days <= 60 ? "31-60" : days <= 90 ? "61-90" : "90+";
      return bucket === params.bucket;
    });
  }
  rows.sort((a, b) => (b.daysOverdue ?? 0) - (a.daysOverdue ?? 0));
  return paginate(rows, params.page, params.pageSize ?? 20);
}

export function getAllInvoices(): Invoice[] {
  return invoices;
}

export function getAllCustomers() {
  return data.customers;
}

export function getDemoMeta() {
  return {
    generatedAt: data.generatedAt,
    counts: {
      customers: data.customers.length,
      products: products.length,
      invoices: invoices.length,
      payments: invoices.reduce((sum, i) => sum + i.payments.length, 0),
      dispatches: data.dispatches.length,
    },
  };
}
