import "server-only";
import { createSupabaseServerClient } from "@/lib/supabase/server";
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
  Supplier,
  SupplierPayment,
  SyncEntry,
} from "./types";

type Row = Record<string, any>;

const num = (value: unknown) => Number(value ?? 0);
const day = (value: unknown) => (value ? String(value).slice(0, 10) : null);

function pageOf<T>(items: T[], total: number, page: number, pageSize: number): Page<T> {
  return {
    items,
    total,
    page,
    pageSize,
    pageCount: Math.max(1, Math.ceil(total / pageSize)),
  };
}

function mapCustomer(row: Row): Customer {
  return {
    id: row.id,
    sourceId: row.source_id ?? "",
    name: row.name ?? "",
    contactPerson: row.contact_person ?? "",
    mobile: row.mobile ?? "",
    whatsapp: row.whatsapp,
    email: row.email ?? "",
    gstin: row.gstin ?? "",
    pan: row.pan ?? "",
    city: row.city ?? "",
    state: row.state ?? "",
    pincode: row.pincode ?? "",
    billingAddress: row.billing_address ?? "",
    creditLimit: num(row.credit_limit),
    paymentTermsDays: num(row.payment_terms_days),
    openingBalance: num(row.opening_balance),
    customerType: row.customer_type ?? "wholesale",
    category: row.category ?? "",
    notes: row.notes ?? "",
    isActive: row.is_active !== false,
    createdAt: day(row.source_created_at) ?? undefined,
  };
}

function mapProduct(row: Row, perf?: Row): Product {
  return {
    id: row.id,
    sourceId: row.source_id ?? "",
    sku: row.sku ?? "",
    name: row.name ?? "",
    description: row.description ?? "",
    category: row.category ?? "",
    brand: row.brand ?? "",
    unit: row.unit ?? "PCS",
    hsnCode: row.hsn_code ?? "",
    purchaseRate: num(row.purchase_rate),
    salesRate: num(row.sales_rate),
    wholesaleRate: num(row.wholesale_rate),
    mrp: num(row.mrp),
    stock: num(row.stock_snapshot),
    reorderLevel: num(row.reorder_level),
    isActive: row.is_active !== false,
    quantitySold: num(perf?.quantity_sold),
    revenue: num(perf?.revenue),
  };
}

function mapPayment(row: Row): Payment {
  return {
    id: row.id,
    invoiceId: row.invoice_id ?? "",
    invoiceNumber: row.invoice_number ?? "",
    customerId: row.customer_id ?? "",
    amount: num(row.amount),
    paymentDate: day(row.payment_date) ?? "",
    paymentMode: row.payment_mode ?? "",
    reference: row.reference ?? "",
    notes: row.source_notes ?? row.notes ?? "",
  };
}

function mapInvoice(row: Row, items: Invoice["items"] = [], payments: Payment[] = []): Invoice {
  const due = day(row.due_date) ?? day(row.invoice_date);
  const today = new Date();
  const days = row.outstanding_amount
    ? Math.max(0, Math.floor((today.getTime() - new Date(`${due}T00:00:00Z`).getTime()) / 86400000))
    : 0;
  return {
    id: row.id,
    sourceId: row.source_id ?? "",
    invoiceNumber: row.invoice_number ?? "",
    invoiceDate: day(row.invoice_date) ?? "",
    dueDate: due,
    customerId: row.customer_id ?? "",
    customerName: row.customer_name ?? "",
    billingAddress: row.billing_address ?? "",
    shippingAddress: row.shipping_address ?? "",
    taxableAmount: num(row.taxable_amount),
    taxAmount: num(row.tax_amount),
    freightAmount: num(row.freight_amount),
    roundOff: num(row.round_off),
    totalAmount: num(row.total_amount),
    receivedAmount: num(row.received_amount),
    returnAmount: num(row.return_amount),
    outstandingAmount: num(row.outstanding_amount),
    paymentStatus: row.payment_status ?? "unpaid",
    sourceStatus: row.source_status ?? "",
    internalNotes: row.internal_notes ?? "",
    isCancelled: Boolean(row.is_cancelled),
    items,
    payments,
    daysOverdue: days,
  };
}

function mapDispatch(row: Row): Dispatch {
  const invoice = row.sales_invoices ?? {};
  const customer = row.customers ?? {};
  return {
    id: row.id,
    invoiceId: row.invoice_id,
    invoiceNumber: invoice.invoice_number ?? "",
    customerId: row.customer_id ?? "",
    customerName: customer.name ?? invoice.customer_name ?? "",
    city: customer.city ?? "",
    packingStatus: row.packing_status ?? "not_packed",
    dispatchStatus: row.dispatch_status ?? "not_dispatched",
    courierCompany: row.courier_company,
    trackingNumber: row.tracking_number,
    parcelsCount: num(row.parcels_count),
    weightKg: row.weight_kg == null ? null : num(row.weight_kg),
    freightCost: num(row.freight_cost),
    dispatchDate: day(row.dispatch_date),
    expectedDeliveryDate: day(row.expected_delivery_date),
    actualDeliveryDate: day(row.actual_delivery_date),
    remarks: row.remarks ?? "",
  };
}

function mapReminder(row: Row): Reminder {
  return {
    id: row.id,
    type: row.type ?? "general",
    title: row.title ?? "",
    entityType: row.entity_type ?? "",
    entityId: row.entity_id ?? "",
    entityLabel: "",
    message: row.message ?? "",
    dueAt: day(row.due_at) ?? "",
    status: row.status ?? "pending",
    priority: row.priority ?? "normal",
    assignedTo: "",
    createdAt: day(row.created_at) ?? "",
  };
}

function mapExpense(row: Row): Expense {
  return {
    id: row.id,
    category: row.category ?? "other",
    expenseDate: day(row.expense_date) ?? "",
    amount: num(row.amount),
    paymentMethod: row.payment_method ?? "",
    vendor: row.vendor ?? "",
    reference: row.reference ?? "",
    notes: row.notes ?? "",
  };
}

function searchTerm(value: string | undefined): string {
  return (value ?? "").replace(/[(),%*]/g, " ").trim();
}

async function client() {
  return createSupabaseServerClient();
}

// ------------------------------------------------------------------ customers
export async function sbListCustomers(params: {
  q?: string;
  page?: number;
  pageSize?: number;
  status?: string;
  sort?: string;
}): Promise<Page<Customer & { stats: CustomerStats }>> {
  const supabase = await client();
  const page = Math.max(1, params.page ?? 1);
  const pageSize = params.pageSize ?? 20;
  let query = supabase.from("customers").select("*", { count: "exact" });
  const q = searchTerm(params.q);
  if (q) query = query.or(`name.ilike.%${q}%,mobile.ilike.%${q}%,gstin.ilike.%${q}%,city.ilike.%${q}%`);
  if (params.status === "active") query = query.eq("is_active", true);
  if (params.status === "inactive") query = query.eq("is_active", false);
  query = query.order(params.sort === "recent" ? "source_modified_at" : "name", {
    ascending: params.sort !== "recent",
  });
  query = query.range((page - 1) * pageSize, page * pageSize - 1);
  const { data, count } = await query;
  const rows = (data ?? []).map(mapCustomer);
  const ids = rows.map((r) => r.id);
  const stats = new Map<string, CustomerStats>();
  if (ids.length) {
    const { data: sales } = await supabase
      .from("v_customer_sales")
      .select("customer_id, invoice_count, sales_amount, collected_amount, outstanding_amount, last_invoice_date")
      .in("customer_id", ids);
    for (const row of sales ?? []) {
      stats.set(row.customer_id, {
        invoiceCount: num(row.invoice_count),
        totalSales: num(row.sales_amount),
        received: num(row.collected_amount),
        outstanding: num(row.outstanding_amount),
        overdue: 0,
        lastInvoiceDate: day(row.last_invoice_date) ?? undefined,
      });
    }
  }
  const items = rows.map((row) => ({
    ...row,
    stats: stats.get(row.id) ?? {
      invoiceCount: 0,
      totalSales: 0,
      received: 0,
      outstanding: 0,
      overdue: 0,
    },
  }));
  return pageOf(items, count ?? 0, page, pageSize);
}

export async function sbGetCustomer(id: string): Promise<CustomerDetail | null> {
  const supabase = await client();
  const { data: row } = await supabase.from("customers").select("*").eq("id", id).maybeSingle();
  if (!row) return null;
  const customer = mapCustomer(row);
  const [{ data: invoices }, { data: payments }, { data: ledger }, { data: addresses }, { data: sales }] =
    await Promise.all([
      supabase
        .from("sales_invoices")
        .select("*")
        .eq("customer_id", id)
        .order("invoice_date", { ascending: false })
        .limit(200),
      supabase
        .from("customer_payments")
        .select("*")
        .eq("customer_id", id)
        .order("payment_date", { ascending: false })
        .limit(200),
      supabase
        .from("v_customer_ledger")
        .select("*")
        .eq("customer_id", id)
        .order("entry_date", { ascending: true }),
      supabase.from("customer_addresses").select("*").eq("customer_id", id),
      supabase
        .from("v_customer_sales")
        .select("*")
        .eq("customer_id", id)
        .maybeSingle(),
    ]);
  const stats: CustomerStats = {
    invoiceCount: num(sales?.invoice_count),
    totalSales: num(sales?.sales_amount),
    received: num(sales?.collected_amount),
    outstanding: num(sales?.outstanding_amount),
    overdue: 0,
    lastInvoiceDate: day(sales?.last_invoice_date) ?? undefined,
  };
  return {
    customer,
    stats,
    invoices: (invoices ?? []).map((inv) => mapInvoice(inv)),
    payments: (payments ?? []).map(mapPayment),
    ledger: (ledger ?? []).map(
      (entry): LedgerEntry => ({
        date: day(entry.entry_date) ?? "",
        type: entry.entry_type,
        description: entry.description ?? "",
        reference: entry.reference ?? "",
        debit: num(entry.debit),
        credit: num(entry.credit),
        balance: num(entry.balance),
      }),
    ),
    addresses: (addresses ?? []).map((a) => ({
      label: a.label ?? "Address",
      line: [a.line1, a.line2].filter(Boolean).join(", "),
      city: a.city ?? "",
      state: a.state ?? "",
      pincode: a.pincode ?? "",
      isDefault: Boolean(a.is_default),
    })),
  };
}

// ------------------------------------------------------------------ products
export async function sbListProducts(params: {
  q?: string;
  page?: number;
  pageSize?: number;
  category?: string;
  status?: string;
  sort?: string;
}): Promise<Page<Product>> {
  const supabase = await client();
  const page = Math.max(1, params.page ?? 1);
  const pageSize = params.pageSize ?? 20;
  const q = searchTerm(params.q);

  if (params.status === "low" || params.status === "out") {
    // stock <= reorder_level is a column comparison PostgREST cannot express,
    // so filter the (small) active catalogue in memory.
    let query = supabase
      .from("products")
      .select("*")
      .eq("is_active", true)
      .order("name")
      .limit(5000);
    if (q) query = query.or(`name.ilike.%${q}%,sku.ilike.%${q}%`);
    if (params.category) query = query.eq("category", params.category);
    const { data } = await query;
    const filtered = (data ?? []).filter((row) =>
      params.status === "out" ? num(row.stock_snapshot) <= 0 : num(row.stock_snapshot) > 0 && num(row.stock_snapshot) <= num(row.reorder_level),
    );
    const items = filtered.slice((page - 1) * pageSize, page * pageSize).map((row) => mapProduct(row));
    return pageOf(items, filtered.length, page, pageSize);
  }

  let query = supabase.from("products").select("*", { count: "exact" });
  if (q) query = query.or(`name.ilike.%${q}%,sku.ilike.%${q}%,brand.ilike.%${q}%`);
  if (params.category) query = query.eq("category", params.category);
  if (params.status === "active") query = query.eq("is_active", true);
  if (params.status === "inactive") query = query.eq("is_active", false);
  query = query.order(params.sort === "stock" ? "stock_snapshot" : "name", {
    ascending: params.sort === "stock",
  });
  query = query.range((page - 1) * pageSize, page * pageSize - 1);
  const { data, count } = await query;
  const rows = (data ?? []).map((row) => mapProduct(row));
  if (rows.length) {
    const { data: perf } = await supabase
      .from("v_product_sales")
      .select("product_id, quantity_sold, revenue")
      .in("product_id", rows.map((r) => r.id));
    const perfMap = new Map((perf ?? []).map((p) => [p.product_id, p]));
    rows.forEach((row) => {
      const match = perfMap.get(row.id);
      row.quantitySold = num(match?.quantity_sold);
      row.revenue = num(match?.revenue);
    });
    if (params.sort === "revenue") rows.sort((a, b) => (b.revenue ?? 0) - (a.revenue ?? 0));
  }
  return pageOf(rows, count ?? 0, page, pageSize);
}

export async function sbProductCategories(): Promise<string[]> {
  const supabase = await client();
  const { data } = await supabase.from("products").select("category").limit(5000);
  return [...new Set((data ?? []).map((r) => r.category).filter(Boolean))].sort() as string[];
}

// ------------------------------------------------------------------ invoices
export async function sbListInvoices(params: {
  q?: string;
  page?: number;
  pageSize?: number;
  status?: string;
  from?: string;
  to?: string;
  customerId?: string;
  sort?: string;
}): Promise<Page<Invoice>> {
  const supabase = await client();
  const page = Math.max(1, params.page ?? 1);
  const pageSize = params.pageSize ?? 20;
  let query = supabase.from("sales_invoices").select("*", { count: "exact" });
  const q = searchTerm(params.q);
  if (q) query = query.or(`invoice_number.ilike.%${q}%,customer_name.ilike.%${q}%`);
  if (params.customerId) query = query.eq("customer_id", params.customerId);
  if (params.status === "overdue") {
    query = query.gt("outstanding_amount", 0).lt("due_date", new Date().toISOString().slice(0, 10));
  } else if (params.status === "cancelled") {
    query = query.eq("is_cancelled", true);
  } else if (params.status) {
    query = query.eq("payment_status", params.status);
  }
  if (params.from) query = query.gte("invoice_date", params.from);
  if (params.to) query = query.lte("invoice_date", params.to);
  query = query.order(params.sort === "amount" ? "total_amount" : params.sort === "outstanding" ? "outstanding_amount" : "invoice_date", {
    ascending: false,
  });
  query = query.range((page - 1) * pageSize, page * pageSize - 1);
  const { data, count } = await query;
  return pageOf((data ?? []).map((row) => mapInvoice(row)), count ?? 0, page, pageSize);
}

export async function sbGetInvoice(id: string): Promise<Invoice | null> {
  const supabase = await client();
  const { data: row } = await supabase.from("sales_invoices").select("*").eq("id", id).maybeSingle();
  if (!row) return null;
  const [{ data: items }, { data: payments }] = await Promise.all([
    supabase.from("sales_invoice_items").select("*").eq("invoice_id", id).order("position"),
    supabase.from("customer_payments").select("*").eq("invoice_id", id).order("payment_date"),
  ]);
  return mapInvoice(
    row,
    (items ?? []).map((item) => ({
      id: item.id,
      productId: item.product_id ?? "",
      sku: item.sku ?? "",
      name: item.name ?? "",
      quantity: num(item.quantity),
      freeQuantity: num(item.free_quantity),
      unit: item.unit ?? "",
      rate: num(item.rate),
      discountAmount: num(item.discount_amount),
      discountPercent: num(item.discount_percent),
      taxableAmount: num(item.taxable_amount),
      taxRate: num(item.tax_rate),
      taxAmount: num(item.tax_amount),
      totalAmount: num(item.total_amount),
    })),
    (payments ?? []).map(mapPayment),
  );
}

// ------------------------------------------------------------------ dispatch
export async function sbListDispatches(params: {
  q?: string;
  page?: number;
  pageSize?: number;
  status?: string;
}): Promise<Page<Dispatch>> {
  const supabase = await client();
  const page = Math.max(1, params.page ?? 1);
  const pageSize = params.pageSize ?? 20;
  let query = supabase
    .from("dispatches")
    .select("*, sales_invoices(invoice_number), customers(name, city)", { count: "exact" });
  const q = searchTerm(params.q);
  if (q) query = query.or(`tracking_number.ilike.%${q}%,courier_company.ilike.%${q}%`);
  if (params.status === "pending") query = query.in("dispatch_status", ["not_dispatched", "ready"]);
  else if (params.status === "in_transit") query = query.in("dispatch_status", ["dispatched", "in_transit"]);
  else if (params.status && params.status !== "all") query = query.eq("dispatch_status", params.status);
  query = query.order("dispatch_date", { ascending: false, nullsFirst: false });
  query = query.range((page - 1) * pageSize, page * pageSize - 1);
  const { data, count } = await query;
  return pageOf((data ?? []).map(mapDispatch), count ?? 0, page, pageSize);
}

export async function sbGetDispatch(id: string): Promise<Dispatch | null> {
  const supabase = await client();
  const { data } = await supabase
    .from("dispatches")
    .select("*, sales_invoices(invoice_number), customers(name, city)")
    .eq("id", id)
    .maybeSingle();
  return data ? mapDispatch(data) : null;
}

export async function sbDispatchSummary() {
  const supabase = await client();
  const { data } = await supabase.from("v_dispatch_summary").select("*").maybeSingle();
  return {
    notPacked: num(data?.not_packed),
    packed: num(data?.packed),
    inTransit: num(data?.in_transit),
    delivered: num(data?.delivered),
    failed: num(data?.failed),
  };
}

// ------------------------------------------------------------------ reminders
export async function sbListReminders(params: {
  status?: string;
  type?: string;
  page?: number;
  pageSize?: number;
}): Promise<Page<Reminder>> {
  const supabase = await client();
  const page = Math.max(1, params.page ?? 1);
  const pageSize = params.pageSize ?? 30;
  let query = supabase.from("reminders").select("*", { count: "exact" });
  if (params.status && params.status !== "all") query = query.eq("status", params.status);
  if (params.type && params.type !== "all") query = query.eq("type", params.type);
  query = query.order("due_at", { ascending: true }).range((page - 1) * pageSize, page * pageSize - 1);
  const { data, count } = await query;
  return pageOf((data ?? []).map(mapReminder), count ?? 0, page, pageSize);
}

export async function sbListFollowUps(params: { status?: string } = {}): Promise<FollowUp[]> {
  const supabase = await client();
  let query = supabase.from("follow_up_tasks").select("*").order("due_date", { ascending: true });
  if (params.status && params.status !== "all") query = query.eq("status", params.status);
  const { data } = await query;
  return (data ?? []).map((row) => ({
    id: row.id,
    title: row.title ?? "",
    entityType: row.entity_type ?? "",
    entityId: row.entity_id ?? "",
    entityLabel: "",
    dueDate: day(row.due_date) ?? "",
    status: row.status ?? "open",
    priority: row.priority ?? "normal",
    assignedTo: "",
    notes: row.notes ?? "",
  }));
}

// ------------------------------------------------------------------ expenses
export async function sbListExpenses(params: {
  q?: string;
  category?: string;
  from?: string;
  to?: string;
  page?: number;
  pageSize?: number;
}): Promise<Page<Expense>> {
  const supabase = await client();
  const page = Math.max(1, params.page ?? 1);
  const pageSize = params.pageSize ?? 25;
  let query = supabase.from("expenses").select("*", { count: "exact" });
  const q = searchTerm(params.q);
  if (q) query = query.or(`vendor.ilike.%${q}%,reference.ilike.%${q}%,notes.ilike.%${q}%`);
  if (params.category && params.category !== "all") query = query.eq("category", params.category);
  if (params.from) query = query.gte("expense_date", params.from);
  if (params.to) query = query.lte("expense_date", params.to);
  query = query.order("expense_date", { ascending: false }).range((page - 1) * pageSize, page * pageSize - 1);
  const { data, count } = await query;
  return pageOf((data ?? []).map(mapExpense), count ?? 0, page, pageSize);
}

export async function sbExpenseSummary() {
  const supabase = await client();
  const { data } = await supabase.from("expenses").select("amount, category, expense_date").limit(10000);
  const byCategory = new Map<string, number>();
  let total = 0;
  let monthTotal = 0;
  const month = new Date().toISOString().slice(0, 7);
  for (const row of data ?? []) {
    total += num(row.amount);
    byCategory.set(row.category, (byCategory.get(row.category) ?? 0) + num(row.amount));
    if (String(row.expense_date).startsWith(month)) monthTotal += num(row.amount);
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
export async function sbListSuppliers(): Promise<Supplier[]> {
  const supabase = await client();
  const [{ data: suppliers }, { data: purchases }] = await Promise.all([
    supabase.from("suppliers").select("*").order("name"),
    supabase.from("purchase_invoices").select("supplier_id, outstanding_amount, purchase_date"),
  ]);
  const stats = new Map<string, { outstanding: number; count: number; last?: string }>();
  for (const row of purchases ?? []) {
    const stat = stats.get(row.supplier_id) ?? { outstanding: 0, count: 0 };
    stat.outstanding += num(row.outstanding_amount);
    stat.count += 1;
    if (!stat.last || String(row.purchase_date) > stat.last) stat.last = day(row.purchase_date) ?? undefined;
    stats.set(row.supplier_id, stat);
  }
  return (suppliers ?? []).map((row) => ({
    id: row.id,
    sourceId: row.source_id ?? "",
    name: row.name ?? "",
    contactPerson: row.contact_person ?? "",
    mobile: row.mobile ?? "",
    email: row.email ?? "",
    gstin: row.gstin ?? "",
    city: row.city ?? "",
    state: row.state ?? "",
    creditLimit: num(row.credit_limit),
    paymentTerms: row.payment_terms ?? "",
    openingBalance: num(row.opening_balance),
    isActive: row.is_active !== false,
    outstanding: stats.get(row.id)?.outstanding ?? num(row.opening_balance),
    purchaseCount: stats.get(row.id)?.count ?? 0,
    lastPurchaseDate: stats.get(row.id)?.last,
  }));
}

export async function sbListPurchases(params: { q?: string; page?: number; pageSize?: number }): Promise<Page<PurchaseInvoice>> {
  const supabase = await client();
  const page = Math.max(1, params.page ?? 1);
  const pageSize = params.pageSize ?? 20;
  let query = supabase
    .from("purchase_invoices")
    .select("*, purchase_invoice_items(*)", { count: "exact" });
  const q = searchTerm(params.q);
  if (q) query = query.or(`purchase_number.ilike.%${q}%,supplier_name.ilike.%${q}%`);
  query = query.order("purchase_date", { ascending: false }).range((page - 1) * pageSize, page * pageSize - 1);
  const { data, count } = await query;
  const items = (data ?? []).map((row) => ({
    id: row.id,
    purchaseNumber: row.purchase_number ?? "",
    purchaseDate: day(row.purchase_date) ?? "",
    dueDate: day(row.due_date),
    supplierId: row.supplier_id ?? "",
    supplierName: row.supplier_name ?? "",
    taxableAmount: num(row.taxable_amount),
    taxAmount: num(row.tax_amount),
    totalAmount: num(row.total_amount),
    paidAmount: num(row.paid_amount),
    outstandingAmount: num(row.outstanding_amount),
    paymentStatus: row.payment_status ?? "unpaid",
    items: (row.purchase_invoice_items ?? []).map((item: Row) => ({
      id: item.id,
      productId: item.product_id ?? "",
      sku: item.sku ?? "",
      name: item.name ?? "",
      quantity: num(item.quantity),
      unit: item.unit ?? "",
      rate: num(item.rate),
      taxRate: num(item.tax_rate),
      taxAmount: num(item.tax_amount),
      totalAmount: num(item.total_amount),
    })),
  }));
  return pageOf(items, count ?? 0, page, pageSize);
}

export async function sbListSupplierPayments(): Promise<SupplierPayment[]> {
  const supabase = await client();
  const { data } = await supabase
    .from("supplier_payments")
    .select("*, suppliers(name), purchase_invoices(purchase_number)")
    .order("payment_date", { ascending: false })
    .limit(200);
  return (data ?? []).map((row) => ({
    id: row.id,
    supplierId: row.supplier_id ?? "",
    supplierName: row.suppliers?.name ?? "",
    purchaseId: row.invoice_id ?? "",
    purchaseNumber: row.purchase_invoices?.purchase_number ?? "",
    amount: num(row.amount),
    paymentDate: day(row.payment_date) ?? "",
    paymentMode: row.payment_mode ?? "",
    reference: row.reference ?? "",
  }));
}

export async function sbListReturns(): Promise<SalesReturn[]> {
  const supabase = await client();
  const { data } = await supabase
    .from("sales_returns")
    .select("*, customers(name), sales_invoices(invoice_number)")
    .order("return_date", { ascending: false })
    .limit(200);
  return (data ?? []).map((row) => ({
    id: row.id,
    returnNumber: row.return_number ?? "",
    returnDate: day(row.return_date) ?? "",
    invoiceId: row.invoice_id ?? "",
    invoiceNumber: row.sales_invoices?.invoice_number ?? "",
    customerId: row.customer_id ?? "",
    customerName: row.customers?.name ?? "",
    reason: row.reason ?? "",
    totalAmount: num(row.total_amount),
    refundAmount: num(row.refund_amount),
    status: row.status ?? "open",
  }));
}

export async function sbListNotifications(): Promise<NotificationLog[]> {
  const supabase = await client();
  const { data } = await supabase.from("notification_logs").select("*").order("created_at", { ascending: false }).limit(100);
  return (data ?? []).map((row) => ({
    id: row.id,
    channel: row.channel ?? "",
    recipient: row.recipient ?? "",
    subject: row.subject ?? "",
    body: row.body ?? "",
    status: row.status ?? "queued",
    sentAt: day(row.sent_at ?? row.created_at) ?? "",
    entityId: row.reminder_id ?? "",
    channelLabel: row.subject ?? "",
  }));
}

export async function sbSyncHistory(): Promise<SyncEntry[]> {
  const supabase = await client();
  const { data } = await supabase.from("sync_history").select("*").order("created_at", { ascending: false }).limit(50);
  return (data ?? []).map((row) => {
    const counts = row.counts ?? {};
    return {
      id: row.id,
      file: "backup.sql.zip",
      folder: row.folder ?? "",
      status: row.status ?? "unknown",
      customers: num(counts.customers),
      products: num(counts.products),
      invoices: num(counts.sales_invoices),
      payments: num(counts.customer_payments),
      durationSeconds: 0,
      syncedAt: row.finished_at ?? row.created_at ?? "",
      checksum: (row.archive_sha256 ?? "").slice(0, 16) + "…",
      message: row.error ?? undefined,
    };
  });
}

export async function sbGetSettings(): Promise<OrgSettings> {
  const supabase = await client();
  const { data } = await supabase.from("organizations").select("*").maybeSingle();
  return {
    companyName: data?.name ?? "Wholesale CRM",
    gstin: data?.gstin ?? "",
    address: data?.address ?? "",
    city: data?.city ?? "",
    state: data?.state ?? "",
    pincode: data?.pincode ?? "",
    phone: data?.phone ?? "",
    email: data?.email ?? "",
    booksFrom: day(data?.books_from) ?? "",
  };
}

// ------------------------------------------------------------------ dashboard
export async function sbGetDashboard(): Promise<DashboardData> {
  const supabase = await client();
  const today = new Date();
  const monthStart = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1)).toISOString().slice(0, 10);
  const [
    { data: kpis },
    { data: trend },
    { data: ageing },
    { data: recent },
    { data: topCustomers },
    { data: topProducts },
    { data: reminders },
    { data: payments },
    { data: dispatch },
    { data: sync },
    { data: products },
  ] = await Promise.all([
    supabase.from("v_dashboard_kpis").select("*").maybeSingle(),
    supabase.from("v_monthly_sales").select("*").order("month").limit(24),
    supabase.from("v_receivables_ageing").select("*"),
    supabase.from("sales_invoices").select("*").order("invoice_date", { ascending: false }).limit(8),
    supabase.from("v_customer_sales").select("*").order("sales_amount", { ascending: false }).limit(6),
    supabase.from("v_product_sales").select("*").order("revenue", { ascending: false }).limit(6),
    supabase.from("reminders").select("*").eq("status", "pending").order("due_at").limit(5),
    supabase
      .from("customer_payments")
      .select("*, customers(name)")
      .order("payment_date", { ascending: false })
      .limit(6),
    supabase.from("v_dispatch_summary").select("*").maybeSingle(),
    supabase.from("sync_history").select("*").order("created_at", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("products").select("stock_snapshot, reorder_level").limit(5000),
  ]);

  const lowStock = (products ?? []).filter(
    (p) => num(p.stock_snapshot) <= num(p.reorder_level),
  ).length;

  const trendPoints: MonthlyPoint[] = (trend ?? []).map((row) => ({
    month: day(row.month)?.slice(0, 7) ?? "",
    label: new Date(`${day(row.month)}T00:00:00Z`).toLocaleDateString("en-IN", {
      month: "short",
      year: "2-digit",
      timeZone: "UTC",
    }),
    sales: num(row.sales_amount),
    collected: num(row.collected_amount),
    invoices: num(row.invoice_count),
  }));

  const buckets: AgeingBucket[] = ["current", "1-30", "31-60", "61-90", "90+"].map((bucket) => {
    const row = (ageing ?? []).find((r) => r.ageing_bucket === bucket);
    return { bucket: bucket as AgeingBucket["bucket"], amount: num(row?.amount), invoices: num(row?.invoice_count) };
  });

  const pendingReminders = await supabase
    .from("reminders")
    .select("id", { count: "exact", head: true })
    .eq("status", "pending");

  const { data: invoiceCount } = await supabase
    .from("sales_invoices")
    .select("id", { count: "exact", head: true })
    .gte("invoice_date", monthStart)
    .eq("is_cancelled", false);

  return {
    kpis: {
      monthSales: num(kpis?.month_sales),
      previousMonthSales: num(kpis?.previous_month_sales),
      monthCollected: num(kpis?.month_collected),
      monthInvoices: num(kpis?.month_invoice_count),
      totalReceivables: num(kpis?.total_receivables),
      overdueAmount: num(kpis?.overdue_amount),
      overdueInvoices: num(kpis?.overdue_invoice_count),
      activeCustomers: num(kpis?.active_customers),
      activeProducts: num(kpis?.active_products),
      pendingReminders: pendingReminders.count ?? 0,
      lowStock,
      openDispatches: num(dispatch?.not_packed) + num(dispatch?.packed),
    },
    trend: trendPoints,
    ageing: buckets,
    recentInvoices: (recent ?? []).map((row) => mapInvoice(row)),
    topCustomers: (topCustomers ?? []).map((row) => ({
      id: row.customer_id ?? "",
      name: row.customer_name ?? "",
      city: row.city ?? "",
      sales: num(row.sales_amount),
      outstanding: num(row.outstanding_amount),
      invoices: num(row.invoice_count),
    })),
    topProducts: (topProducts ?? []).map((row) => ({
      id: row.product_id ?? "",
      name: row.product_name ?? "",
      sku: row.sku ?? "",
      quantity: num(row.quantity_sold),
      revenue: num(row.revenue),
    })),
    upcomingReminders: (reminders ?? []).map(mapReminder),
    recentPayments: (payments ?? []).map((row) => ({
      ...mapPayment(row),
      customerName: row.customers?.name ?? "",
    })),
    dispatchSummary: {
      notPacked: num(dispatch?.not_packed),
      packed: num(dispatch?.packed),
      inTransit: num(dispatch?.in_transit),
      delivered: num(dispatch?.delivered),
      failed: num(dispatch?.failed),
    },
    sync: sync
      ? {
          id: sync.id,
          file: "backup.sql.zip",
          folder: sync.folder ?? "",
          status: sync.status ?? "unknown",
          customers: num(sync.counts?.customers),
          products: num(sync.counts?.products),
          invoices: num(sync.counts?.sales_invoices),
          payments: num(sync.counts?.customer_payments),
          durationSeconds: 0,
          syncedAt: sync.finished_at ?? sync.created_at ?? "",
          checksum: (sync.archive_sha256 ?? "").slice(0, 16) + "…",
        }
      : null,
  };
}

// ------------------------------------------------------------------ reports
export async function sbGetReports(): Promise<ReportData> {
  const supabase = await client();
  const [
    { data: trend },
    { data: topCustomers },
    { data: topProducts },
    { data: ageing },
    { data: items },
    { data: payments },
    { data: kpis },
  ] = await Promise.all([
    supabase.from("v_monthly_sales").select("*").order("month").limit(24),
    supabase.from("v_customer_sales").select("*").order("sales_amount", { ascending: false }).limit(10),
    supabase.from("v_product_sales").select("*").order("revenue", { ascending: false }).limit(10),
    supabase.from("v_receivables_ageing").select("*"),
    supabase
      .from("sales_invoice_items")
      .select("quantity, total_amount, products(category)")
      .limit(20000),
    supabase.from("customer_payments").select("payment_mode, amount").limit(20000),
    supabase.from("v_dashboard_kpis").select("*").maybeSingle(),
  ]);

  const categoryMap = new Map<string, { revenue: number; quantity: number }>();
  for (const item of items ?? []) {
    const category = (item.products as { category?: string } | null)?.category || "Uncategorised";
    const agg = categoryMap.get(category) ?? { revenue: 0, quantity: 0 };
    agg.revenue += num(item.total_amount);
    agg.quantity += num(item.quantity);
    categoryMap.set(category, agg);
  }
  const modeMap = new Map<string, { amount: number; count: number }>();
  for (const payment of payments ?? []) {
    const mode = payment.payment_mode || "Other";
    const agg = modeMap.get(mode) ?? { amount: 0, count: 0 };
    agg.amount += num(payment.amount);
    agg.count += 1;
    modeMap.set(mode, agg);
  }
  const { count: invoiceCount } = await supabase
    .from("sales_invoices")
    .select("id", { count: "exact", head: true })
    .eq("is_cancelled", false);

  return {
    monthly: (trend ?? []).map((row) => ({
      month: day(row.month)?.slice(0, 7) ?? "",
      label: new Date(`${day(row.month)}T00:00:00Z`).toLocaleDateString("en-IN", {
        month: "short",
        year: "2-digit",
        timeZone: "UTC",
      }),
      sales: num(row.sales_amount),
      collected: num(row.collected_amount),
      invoices: num(row.invoice_count),
    })),
    topCustomers: (topCustomers ?? []).map((row) => ({
      id: row.customer_id ?? "",
      name: row.customer_name ?? "",
      city: row.city ?? "",
      sales: num(row.sales_amount),
      outstanding: num(row.outstanding_amount),
      invoices: num(row.invoice_count),
    })),
    topProducts: (topProducts ?? []).map((row) => ({
      id: row.product_id ?? "",
      name: row.product_name ?? "",
      sku: row.sku ?? "",
      quantity: num(row.quantity_sold),
      revenue: num(row.revenue),
    })),
    ageing: ["current", "1-30", "31-60", "61-90", "90+"].map((bucket) => {
      const row = (ageing ?? []).find((r) => r.ageing_bucket === bucket);
      return { bucket: bucket as AgeingBucket["bucket"], amount: num(row?.amount), invoices: num(row?.invoice_count) };
    }),
    categorySales: [...categoryMap.entries()]
      .map(([category, agg]) => ({ category, ...agg }))
      .sort((a, b) => b.revenue - a.revenue),
    paymentModes: [...modeMap.entries()]
      .map(([mode, agg]) => ({ mode, ...agg }))
      .sort((a, b) => b.amount - a.amount),
    totals: {
      sales: num(kpis?.month_sales) + num(kpis?.previous_month_sales),
      collected: num(kpis?.month_collected),
      outstanding: num(kpis?.total_receivables),
      invoices: invoiceCount ?? 0,
      customers: num(kpis?.active_customers),
      products: num(kpis?.active_products),
      averageInvoice: 0,
    },
  };
}

export async function sbGetReceivableInvoices(params: {
  q?: string;
  bucket?: string;
  page?: number;
  pageSize?: number;
}): Promise<Page<Invoice>> {
  const supabase = await client();
  const page = Math.max(1, params.page ?? 1);
  const pageSize = params.pageSize ?? 20;
  let query = supabase.from("v_receivable_invoices").select("*", { count: "exact" });
  const q = searchTerm(params.q);
  if (q) query = query.or(`invoice_number.ilike.%${q}%,customer_name.ilike.%${q}%`);
  if (params.bucket && params.bucket !== "all") query = query.eq("ageing_bucket", params.bucket);
  query = query.order("days_overdue", { ascending: false }).range((page - 1) * pageSize, page * pageSize - 1);
  const { data, count } = await query;
  const items = (data ?? []).map((row) =>
    mapInvoice({
      ...row,
      due_date: row.due_date,
      outstanding_amount: row.outstanding_amount,
      total_amount: row.total_amount,
      received_amount: row.received_amount,
      invoice_number: row.invoice_number,
      invoice_date: row.invoice_date,
    }),
  );
  return pageOf(items, count ?? 0, page, pageSize);
}
