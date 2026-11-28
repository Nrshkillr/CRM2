import "server-only";
import { createHash } from "node:crypto";
import path from "node:path";
import { cache } from "react";
import { getAgentDataset, type AgentRecord } from "@/lib/agent/client";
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
  InvoiceItem,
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

const UUID_NAMESPACE = "0e8e02d1-6a04-5c6f-9a51-4a2f9a8c3f11";

function uuid5(name: string): string {
  const payload = Buffer.concat([Buffer.from(UUID_NAMESPACE.replace(/-/g, ""), "hex"), Buffer.from(name, "utf8")]);
  const digest = createHash("sha1").update(payload).digest();
  digest[6] = (digest[6] & 0x0f) | 0x50;
  digest[8] = (digest[8] & 0x3f) | 0x80;
  const hex = digest.subarray(0, 16).toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function text(value: unknown): string {
  return value === null || value === undefined ? "" : String(value);
}

function num(value: unknown): number {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function bool(value: unknown): boolean {
  return value === true || value === 1 || value === "1" || value === "true";
}

function strArray(value: unknown): AgentRecord[] {
  return Array.isArray(value) ? (value as AgentRecord[]) : [];
}

function monthKey(value: string): string {
  return value.slice(0, 7);
}

function currentMonth(): string {
  return new Date().toISOString().slice(0, 7);
}

function previousMonth(): string {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)).toISOString().slice(0, 7);
}

function daysBetween(date: string): number {
  if (!date) return 0;
  const value = new Date(`${date.slice(0, 10)}T00:00:00Z`).getTime();
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.floor((Date.now() - value) / 86_400_000));
}

function matches(value: string | undefined | null, query: string): boolean {
  return (value ?? "").toLowerCase().includes(query);
}

function paginate<T>(items: T[], page = 1, pageSize = 20): Page<T> {
  const safeSize = Math.max(1, pageSize);
  const total = items.length;
  const pageCount = Math.max(1, Math.ceil(total / safeSize));
  const safePage = Math.min(Math.max(1, page), pageCount);
  const start = (safePage - 1) * safeSize;
  return { items: items.slice(start, start + safeSize), total, page: safePage, pageSize: safeSize, pageCount };
}

type Model = {
  orgId: string;
  company: OrgSettings;
  customers: Customer[];
  customerById: Map<string, Customer>;
  customerStats: Map<string, CustomerStats>;
  products: Product[];
  productById: Map<string, Product>;
  suppliers: Supplier[];
  invoices: Invoice[];
  invoiceById: Map<string, Invoice>;
  payments: Payment[];
  dispatches: Dispatch[];
  reminders: Reminder[];
  followUps: FollowUp[];
  expenses: Expense[];
  notifications: NotificationLog[];
  purchases: PurchaseInvoice[];
  supplierPayments: SupplierPayment[];
  returns: SalesReturn[];
  syncHistory: SyncEntry[];
};

const getModel = cache(async (): Promise<Model> => {
  const dataset = await getAgentDataset();
  const orgId = dataset.organizationId ?? "";
  const idFor = (entity: string, sourceId: string) => uuid5(`${orgId}:${entity}:${sourceId}`);

  const company: OrgSettings = {
    companyName: text(dataset.company?.name) || "Wholesale CRM",
    gstin: text(dataset.company?.gstin),
    address: text(dataset.company?.address),
    city: text(dataset.company?.city),
    state: text(dataset.company?.state),
    pincode: text(dataset.company?.pincode),
    phone: text(dataset.company?.phone),
    email: text(dataset.company?.email),
    booksFrom: text(dataset.company?.books_from),
  };

  const customers: Customer[] = dataset.entities.customers.map((row) => {
    const sourceId = text(row.source_id);
    return {
      id: idFor("customers", sourceId),
      sourceId,
      name: text(row.name) || "Unnamed customer",
      contactPerson: text(row.contact_person),
      mobile: text(row.mobile),
      whatsapp: text(row.whatsapp) || null,
      email: text(row.email),
      gstin: text(row.gstin),
      pan: text(row.pan) || undefined,
      city: text(row.city),
      state: text(row.state),
      pincode: text(row.pincode),
      billingAddress: text(row.billing_address) || undefined,
      creditLimit: num(row.credit_limit),
      paymentTermsDays: num(row.payment_terms_days),
      openingBalance: num(row.opening_balance),
      customerType: text(row.customer_type) || "wholesale",
      category: text(row.category),
      notes: text(row.notes) || undefined,
      isActive: bool(row.is_active),
      createdAt: text(row.source_created_at) || undefined,
    };
  });
  const customerById = new Map(customers.map((customer) => [customer.id, customer]));
  const customerBySource = new Map(
    dataset.entities.customers.map((row) => [text(row.source_id), idFor("customers", text(row.source_id))]),
  );

  const supplierSourceById = new Map(
    dataset.entities.suppliers.map((row) => [text(row.source_id), idFor("suppliers", text(row.source_id))]),
  );
  const suppliers: Supplier[] = dataset.entities.suppliers.map((row) => {
    const sourceId = text(row.source_id);
    return {
      id: idFor("suppliers", sourceId),
      sourceId,
      name: text(row.name) || "Unnamed supplier",
      contactPerson: text(row.contact_person),
      mobile: text(row.mobile),
      email: text(row.email),
      gstin: text(row.gstin),
      city: text(row.city),
      state: text(row.state),
      creditLimit: num(row.credit_limit),
      paymentTerms: text(row.payment_terms),
      openingBalance: num(row.opening_balance),
      isActive: bool(row.is_active),
    };
  });

  const productBySource = new Map(
    dataset.entities.products.map((row) => [text(row.source_id), idFor("products", text(row.source_id))]),
  );

  const payments: Payment[] = [];
  const paymentsByInvoice = new Map<string, Payment[]>();
  for (const row of dataset.entities.customer_payments) {
    const payment: Payment = {
      id: idFor("customer_payments", text(row.source_id)),
      invoiceId: idFor("sales_invoices", text(row.invoice_source_id)),
      invoiceNumber: text(row.invoice_number),
      customerId: customerBySource.get(text(row.customer_source_id)) ?? "",
      customerName: customerById.get(customerBySource.get(text(row.customer_source_id)) ?? "")?.name,
      amount: num(row.amount),
      paymentDate: text(row.payment_date),
      paymentMode: text(row.payment_mode) || text(row.ledger_name) || "Other",
      reference: text(row.reference),
      notes: text(row.notes),
    };
    payments.push(payment);
    const list = paymentsByInvoice.get(payment.invoiceId) ?? [];
    list.push(payment);
    paymentsByInvoice.set(payment.invoiceId, list);
  }
  payments.sort((a, b) => b.paymentDate.localeCompare(a.paymentDate));

  const invoices: Invoice[] = dataset.entities.sales_invoices.map((row) => {
    const sourceId = text(row.source_id);
    const id = idFor("sales_invoices", sourceId);
    const customerId = customerBySource.get(text(row.customer_source_id)) ?? "";
    const customer = customerById.get(customerId);
    const invoiceDate = text(row.invoice_date);
    const dueDate = text(row.due_date) || null;
    const rawStatus = text(row.payment_status);
    const totalAmount = num(row.total_amount);
    const receivedAmount = num(row.received_amount);
    const outstandingAmount = num(row.outstanding_amount);
    const derivedStatus: Invoice["paymentStatus"] =
      outstandingAmount > 0.01
        ? receivedAmount > 0.01
          ? "partial"
          : "unpaid"
        : receivedAmount > totalAmount + 0.01
          ? "overpaid"
          : "paid";
    const paymentStatus = (["paid", "partial", "unpaid", "overpaid"].includes(rawStatus)
      ? rawStatus
      : derivedStatus) as Invoice["paymentStatus"];
    const items: InvoiceItem[] = strArray(row.items).map((item) => {
      const itemSourceId = text(item.source_id);
      const productId = productBySource.get(text(item.product_source_id)) ?? "";
      return {
        id: idFor("sales_invoice_items", itemSourceId),
        productId,
        sku: text(item.sku),
        name: text(item.name) || "Imported item",
        quantity: num(item.quantity),
        freeQuantity: num(item.free_quantity),
        unit: text(item.unit),
        rate: num(item.rate),
        discountAmount: num(item.discount_amount),
        discountPercent: num(item.discount_percent),
        taxableAmount: num(item.taxable_amount),
        taxRate: num(item.tax_rate),
        taxAmount: num(item.tax_amount),
        totalAmount: num(item.total_amount),
      };
    });
    return {
      id,
      sourceId,
      invoiceNumber: text(row.invoice_number),
      invoiceDate,
      dueDate,
      customerId,
      customerName: text(row.customer_name) || customer?.name || "Unknown",
      customerMobile: customer?.mobile,
      customerCity: customer?.city,
      billingAddress: text(row.billing_address),
      shippingAddress: text(row.shipping_address),
      taxableAmount: num(row.taxable_amount),
      taxAmount: num(row.tax_amount),
      freightAmount: num(row.freight_amount),
      roundOff: num(row.round_off),
      totalAmount,
      receivedAmount,
      returnAmount: num(row.return_amount),
      outstandingAmount,
      paymentStatus,
      sourceStatus: text(row.source_status),
      internalNotes: text(row.source_notes) || undefined,
      isCancelled: bool(row.is_cancelled),
      items,
      payments: paymentsByInvoice.get(id) ?? [],
      daysOverdue: outstandingAmount > 0 ? daysBetween(dueDate || invoiceDate) : 0,
    };
  });
  const invoiceById = new Map(invoices.map((invoice) => [invoice.id, invoice]));

  const customerStats = new Map<string, CustomerStats>(
    customers.map((customer) => [
      customer.id,
      { invoiceCount: 0, totalSales: 0, received: 0, outstanding: 0, overdue: 0 },
    ]),
  );
  const productPerformance = new Map<string, { quantity: number; revenue: number }>();
  for (const invoice of invoices) {
    const stats = customerStats.get(invoice.customerId);
    if (stats) {
      stats.invoiceCount += 1;
      stats.totalSales += invoice.totalAmount;
      stats.received += invoice.receivedAmount;
      stats.outstanding += invoice.outstandingAmount;
      if ((invoice.daysOverdue ?? 0) > 0) stats.overdue += invoice.outstandingAmount;
      if (!stats.lastInvoiceDate || invoice.invoiceDate > stats.lastInvoiceDate) stats.lastInvoiceDate = invoice.invoiceDate;
      if (!stats.firstInvoiceDate || invoice.invoiceDate < stats.firstInvoiceDate) stats.firstInvoiceDate = invoice.invoiceDate;
    }
    if (invoice.isCancelled) continue;
    for (const item of invoice.items) {
      if (!item.productId) continue;
      const perf = productPerformance.get(item.productId) ?? { quantity: 0, revenue: 0 };
      perf.quantity += item.quantity;
      perf.revenue += item.totalAmount;
      productPerformance.set(item.productId, perf);
    }
  }

  const products: Product[] = dataset.entities.products.map((row) => {
    const sourceId = text(row.source_id);
    const id = idFor("products", sourceId);
    const perf = productPerformance.get(id);
    return {
      id,
      sourceId,
      sku: text(row.sku),
      name: text(row.name) || "Unnamed product",
      description: text(row.description),
      category: text(row.category) || "Uncategorised",
      brand: text(row.brand),
      unit: text(row.unit),
      hsnCode: text(row.hsn_code),
      purchaseRate: num(row.purchase_rate),
      salesRate: num(row.sales_rate),
      wholesaleRate: num(row.wholesale_rate),
      mrp: num(row.mrp),
      stock: num(row.stock_snapshot),
      reorderLevel: num(row.reorder_level),
      isActive: bool(row.is_active),
      quantitySold: perf?.quantity ?? 0,
      revenue: perf?.revenue ?? 0,
    };
  });
  const productById = new Map(products.map((product) => [product.id, product]));

  const purchases: PurchaseInvoice[] = dataset.entities.purchase_invoices.map((row) => ({
    id: idFor("purchase_invoices", text(row.source_id)),
    purchaseNumber: text(row.purchase_number),
    purchaseDate: text(row.purchase_date),
    dueDate: text(row.due_date) || null,
    supplierId: supplierSourceById.get(text(row.supplier_source_id)) ?? "",
    supplierName: text(row.supplier_name),
    taxableAmount: num(row.taxable_amount),
    taxAmount: num(row.tax_amount),
    totalAmount: num(row.total_amount),
    paidAmount: num(row.paid_amount),
    outstandingAmount: num(row.outstanding_amount),
    paymentStatus: text(row.payment_status) || "unpaid",
    items: strArray(row.items).map((item) => ({
      id: idFor("purchase_invoice_items", text(item.source_id)),
      productId: productBySource.get(text(item.product_source_id)) ?? "",
      sku: text(item.sku),
      name: text(item.name),
      quantity: num(item.quantity),
      unit: text(item.unit),
      rate: num(item.rate),
      taxRate: num(item.tax_rate),
      taxAmount: num(item.tax_amount),
      totalAmount: num(item.total_amount),
    })),
  }));

  const supplierStats = new Map<string, { outstanding: number; count: number; last?: string }>();
  for (const purchase of purchases) {
    const stat = supplierStats.get(purchase.supplierId) ?? { outstanding: 0, count: 0 };
    stat.outstanding += purchase.outstandingAmount;
    stat.count += 1;
    if (!stat.last || purchase.purchaseDate > stat.last) stat.last = purchase.purchaseDate;
    supplierStats.set(purchase.supplierId, stat);
  }
  const enrichedSuppliers = suppliers.map((supplier) => ({
    ...supplier,
    outstanding: supplierStats.get(supplier.id)?.outstanding ?? supplier.openingBalance,
    purchaseCount: supplierStats.get(supplier.id)?.count ?? 0,
    lastPurchaseDate: supplierStats.get(supplier.id)?.last,
  }));

  const supplierPayments: SupplierPayment[] = dataset.entities.supplier_payments.map((row) => ({
    id: idFor("supplier_payments", text(row.source_id)),
    supplierId: supplierSourceById.get(text(row.supplier_source_id)) ?? "",
    supplierName: text(row.supplier_name),
    purchaseId: idFor("purchase_invoices", text(row.purchase_source_id)),
    purchaseNumber: text(row.purchase_number),
    amount: num(row.amount),
    paymentDate: text(row.payment_date),
    paymentMode: text(row.payment_mode),
    reference: text(row.reference),
  }));

  const returns: SalesReturn[] = dataset.entities.returns.map((row) => ({
    id: idFor("returns", text(row.source_id)),
    returnNumber: text(row.return_number),
    returnDate: text(row.return_date),
    invoiceId: idFor("sales_invoices", text(row.invoice_source_id)),
    invoiceNumber: text(row.invoice_number),
    customerId: customerBySource.get(text(row.customer_source_id)) ?? "",
    customerName: text(row.customer_name),
    reason: text(row.reason),
    totalAmount: num(row.total_amount),
    refundAmount: num(row.refund_amount),
    status: (["open", "approved", "refunded", "rejected"].includes(text(row.status))
      ? text(row.status)
      : "open") as SalesReturn["status"],
  }));

  const dispatches: Dispatch[] = (dataset.crm.dispatches ?? []).map((row) => ({
    id: text(row.id),
    invoiceId: text(row.invoiceId ?? row.invoice_id),
    invoiceNumber: text(row.invoiceNumber ?? row.invoice_number),
    customerId: text(row.customerId ?? row.customer_id),
    customerName: text(row.customerName ?? row.customer_name),
    city: text(row.city),
    packingStatus: (text(row.packingStatus ?? row.packing_status) || "not_packed") as Dispatch["packingStatus"],
    dispatchStatus: (text(row.dispatchStatus ?? row.dispatch_status) || "not_dispatched") as Dispatch["dispatchStatus"],
    courierCompany: text(row.courierCompany ?? row.courier_company) || null,
    trackingNumber: text(row.trackingNumber ?? row.tracking_number) || null,
    parcelsCount: num(row.parcelsCount ?? row.parcels_count),
    weightKg: row.weightKg || row.weight_kg ? num(row.weightKg ?? row.weight_kg) : null,
    freightCost: num(row.freightCost ?? row.freight_cost),
    dispatchDate: text(row.dispatchDate ?? row.dispatch_date) || null,
    expectedDeliveryDate: text(row.expectedDeliveryDate ?? row.expected_delivery_date) || null,
    actualDeliveryDate: text(row.actualDeliveryDate ?? row.actual_delivery_date) || null,
    remarks: text(row.remarks) || undefined,
  }));

  const reminderOverrides = new Map((dataset.crm.reminders ?? []).map((row) => [text(row.id), row]));
  const derivedReminders: Reminder[] = invoices
    .filter((invoice) => invoice.outstandingAmount > 0 && !invoice.isCancelled && (invoice.daysOverdue ?? 0) >= 0)
    .map((invoice) => {
      const id = idFor("reminders", invoice.id);
      const override = reminderOverrides.get(id);
      const priority: Reminder["priority"] = (invoice.daysOverdue ?? 0) >= 90 ? "urgent" : (invoice.daysOverdue ?? 0) >= 30 ? "high" : "normal";
      return {
        id,
        type: "payment",
        title: `Follow up ${invoice.invoiceNumber}`,
        entityType: "invoice",
        entityId: invoice.id,
        entityLabel: invoice.customerName,
        message: `${invoice.customerName} has ${text(invoice.invoiceNumber)} outstanding.`,
        dueAt: text(override?.dueAt ?? `${invoice.dueDate || invoice.invoiceDate}T09:00:00.000Z`),
        status: (text(override?.status) || "pending") as Reminder["status"],
        priority: (text(override?.priority) || priority) as Reminder["priority"],
        assignedTo: text(override?.assignedTo) || "local-operator",
        createdAt: text(override?.createdAt) || `${invoice.invoiceDate}T00:00:00.000Z`,
      };
    });
  const standaloneReminders: Reminder[] = (dataset.crm.reminders ?? [])
    .filter((row) => !derivedReminders.some((reminder) => reminder.id === text(row.id)))
    .filter((row) => Boolean(row.title))
    .map((row) => ({
      id: text(row.id),
      type: text(row.type) || "task",
      title: text(row.title),
      entityType: text(row.entityType ?? row.entity_type) || "general",
      entityId: text(row.entityId ?? row.entity_id),
      entityLabel: text(row.entityLabel ?? row.entity_label),
      message: text(row.message),
      dueAt: text(row.dueAt ?? row.due_at),
      status: (text(row.status) || "pending") as Reminder["status"],
      priority: (text(row.priority) || "normal") as Reminder["priority"],
      assignedTo: text(row.assignedTo ?? row.assigned_to) || "local-operator",
      createdAt: text(row.createdAt ?? row.created_at) || new Date().toISOString(),
    }));
  const reminders = [...derivedReminders, ...standaloneReminders];

  const followUps: FollowUp[] = (dataset.crm.follow_ups ?? []).map((row) => ({
    id: text(row.id),
    title: text(row.title),
    entityType: text(row.entityType ?? row.entity_type) || "customer",
    entityId: text(row.entityId ?? row.entity_id),
    entityLabel: text(row.entityLabel ?? row.entity_label),
    dueDate: text(row.dueDate ?? row.due_date),
    status: (text(row.status) || "open") as FollowUp["status"],
    priority: (text(row.priority) || "normal") as FollowUp["priority"],
    assignedTo: text(row.assignedTo ?? row.assigned_to),
    notes: text(row.notes),
  }));

  const expenses: Expense[] = (dataset.crm.expenses ?? []).map((row) => ({
    id: text(row.id),
    category: text(row.category) || "other",
    expenseDate: text(row.expenseDate ?? row.expense_date),
    amount: num(row.amount),
    paymentMethod: text(row.paymentMethod ?? row.payment_method),
    vendor: text(row.vendor),
    reference: text(row.reference),
    notes: text(row.notes),
  }));

  const notifications: NotificationLog[] = (dataset.crm.notifications ?? []).map((row) => ({
    id: text(row.id),
    channel: text(row.channel),
    recipient: text(row.recipient),
    subject: text(row.subject),
    body: text(row.body),
    status: text(row.status),
    sentAt: text(row.sentAt ?? row.sent_at),
    entityId: text(row.entityId ?? row.entity_id),
    channelLabel: text(row.channelLabel ?? row.channel_label),
  }));

  const syncHistory: SyncEntry[] = dataset.snapshots.map((snapshot) => {
    const counts = (snapshot.counts && typeof snapshot.counts === "object" ? snapshot.counts : {}) as Record<string, unknown>;
    const run = dataset.syncRuns.find((item) => text(item.snapshot_id) === text(snapshot.id));
    const stats = (run?.stats && typeof run.stats === "object" ? run.stats : {}) as Record<string, unknown>;
    return {
      id: text(snapshot.id),
      file: path.basename(text(snapshot.mirrored_path) || "backup.sql.zip"),
      folder: text(snapshot.folder),
      status: text(run?.status ?? snapshot.status) || "imported",
      customers: num(counts.customers),
      products: num(counts.products),
      invoices: num(counts.sales_invoices),
      payments: num(counts.customer_payments),
      durationSeconds: num(stats.duration_seconds),
      syncedAt: text(snapshot.imported_at),
      checksum: text(snapshot.archive_sha256),
      message: text(snapshot.remote_error) || undefined,
    };
  });

  return {
    orgId,
    company,
    customers,
    customerById,
    customerStats,
    products,
    productById,
    suppliers: enrichedSuppliers,
    invoices,
    invoiceById,
    payments,
    dispatches,
    reminders,
    followUps,
    expenses,
    notifications,
    purchases,
    supplierPayments,
    returns,
    syncHistory,
  };
});

function getMonthlySeries(model: Model, months = 12): MonthlyPoint[] {
  const now = new Date();
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const points: MonthlyPoint[] = [];
  for (let offset = months - 1; offset >= 0; offset -= 1) {
    const date = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() - offset, 1));
    points.push({
      month: date.toISOString().slice(0, 7),
      label: date.toLocaleDateString("en-IN", { month: "short", year: "2-digit", timeZone: "UTC" }),
      sales: 0,
      collected: 0,
      invoices: 0,
    });
  }
  const byMonth = new Map(points.map((point) => [point.month, point]));
  for (const invoice of model.invoices) {
    if (invoice.isCancelled) continue;
    const point = byMonth.get(monthKey(invoice.invoiceDate));
    if (!point) continue;
    point.sales += invoice.totalAmount;
    point.collected += invoice.receivedAmount;
    point.invoices += 1;
  }
  return points;
}

function getAgeing(model: Model): AgeingBucket[] {
  const buckets: Record<string, AgeingBucket> = {
    current: { bucket: "current", amount: 0, invoices: 0 },
    "1-30": { bucket: "1-30", amount: 0, invoices: 0 },
    "31-60": { bucket: "31-60", amount: 0, invoices: 0 },
    "61-90": { bucket: "61-90", amount: 0, invoices: 0 },
    "90+": { bucket: "90+", amount: 0, invoices: 0 },
  };
  for (const invoice of model.invoices) {
    if (invoice.outstandingAmount <= 0 || invoice.isCancelled) continue;
    const days = invoice.daysOverdue ?? 0;
    const bucket = days <= 0 ? "current" : days <= 30 ? "1-30" : days <= 60 ? "31-60" : days <= 90 ? "61-90" : "90+";
    buckets[bucket].amount += invoice.outstandingAmount;
    buckets[bucket].invoices += 1;
  }
  return Object.values(buckets);
}

function getTopCustomers(model: Model, limit = 8) {
  return [...model.customerStats.entries()]
    .map(([id, stats]) => ({
      id,
      name: model.customerById.get(id)?.name ?? "Unknown",
      city: model.customerById.get(id)?.city ?? "",
      sales: stats.totalSales,
      outstanding: stats.outstanding,
      invoices: stats.invoiceCount,
    }))
    .filter((customer) => customer.invoices > 0)
    .sort((a, b) => b.sales - a.sales)
    .slice(0, limit);
}

function getTopProducts(model: Model, limit = 8) {
  return model.products
    .filter((product) => (product.quantitySold ?? 0) > 0)
    .sort((a, b) => (b.revenue ?? 0) - (a.revenue ?? 0))
    .slice(0, limit)
    .map((product) => ({
      id: product.id,
      name: product.name,
      sku: product.sku,
      quantity: product.quantitySold ?? 0,
      revenue: product.revenue ?? 0,
    }));
}

function summarizeDispatches(model: Model) {
  const summary = { notPacked: 0, packed: 0, inTransit: 0, delivered: 0, failed: 0 };
  for (const dispatch of model.dispatches) {
    if (dispatch.packingStatus === "not_packed") summary.notPacked += 1;
    if (dispatch.packingStatus === "packed") summary.packed += 1;
    if (["dispatched", "in_transit"].includes(dispatch.dispatchStatus)) summary.inTransit += 1;
    if (dispatch.dispatchStatus === "delivered") summary.delivered += 1;
    if (["failed", "returned"].includes(dispatch.dispatchStatus)) summary.failed += 1;
  }
  return summary;
}

export async function listCustomers(params: {
  q?: string;
  page?: number;
  pageSize?: number;
  status?: string;
  sort?: string;
}): Promise<Page<Customer & { stats: CustomerStats }>> {
  const model = await getModel();
  const q = (params.q ?? "").trim().toLowerCase();
  let rows = model.customers.map((customer) => ({ ...customer, stats: model.customerStats.get(customer.id)! }));
  if (q) {
    rows = rows.filter(
      (customer) =>
        matches(customer.name, q) ||
        matches(customer.mobile, q) ||
        matches(customer.gstin, q) ||
        matches(customer.city, q) ||
        matches(customer.contactPerson, q),
    );
  }
  if (params.status === "active") rows = rows.filter((customer) => customer.isActive);
  if (params.status === "inactive") rows = rows.filter((customer) => !customer.isActive);
  if (params.status === "outstanding") rows = rows.filter((customer) => customer.stats.outstanding > 0);
  if (params.status === "overdue") rows = rows.filter((customer) => customer.stats.overdue > 0);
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

export async function getCustomer(id: string): Promise<CustomerDetail | null> {
  const model = await getModel();
  const customer = model.customerById.get(id);
  if (!customer) return null;
  const customerInvoices = model.invoices
    .filter((invoice) => invoice.customerId === id)
    .sort((a, b) => b.invoiceDate.localeCompare(a.invoiceDate));
  const payments = customerInvoices.flatMap((invoice) => invoice.payments);
  const entries: Omit<LedgerEntry, "balance">[] = [];
  if (customer.openingBalance !== 0) {
    entries.push({
      date: model.company.booksFrom || "2022-01-01",
      type: "opening",
      description: "Opening balance",
      debit: customer.openingBalance,
      credit: 0,
    });
  }
  for (const invoice of [...customerInvoices].reverse()) {
    entries.push({
      date: invoice.invoiceDate,
      type: "invoice",
      description: `Invoice ${invoice.invoiceNumber}`,
      reference: invoice.invoiceNumber,
      debit: invoice.totalAmount,
      credit: 0,
    });
    for (const payment of invoice.payments) {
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
  const ledger = entries.map((entry) => {
    balance += entry.debit - entry.credit;
    return { ...entry, balance };
  });
  return {
    customer,
    stats: model.customerStats.get(id)!,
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

export async function listProducts(params: {
  q?: string;
  page?: number;
  pageSize?: number;
  category?: string;
  status?: string;
  sort?: string;
}): Promise<Page<Product>> {
  const model = await getModel();
  const q = (params.q ?? "").trim().toLowerCase();
  let rows = model.products;
  if (q) rows = rows.filter((product) => matches(product.name, q) || matches(product.sku, q) || matches(product.brand, q));
  if (params.category) rows = rows.filter((product) => product.category === params.category);
  if (params.status === "active") rows = rows.filter((product) => product.isActive);
  if (params.status === "inactive") rows = rows.filter((product) => !product.isActive);
  if (params.status === "low") rows = rows.filter((product) => product.stock > 0 && product.stock <= product.reorderLevel);
  if (params.status === "out") rows = rows.filter((product) => product.stock <= 0);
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

export async function getProductCategories(): Promise<string[]> {
  const model = await getModel();
  return [...new Set(model.products.map((product) => product.category).filter(Boolean))].sort();
}

export async function listInvoices(params: {
  q?: string;
  page?: number;
  pageSize?: number;
  status?: string;
  from?: string;
  to?: string;
  customerId?: string;
  sort?: string;
}): Promise<Page<Invoice>> {
  const model = await getModel();
  const q = (params.q ?? "").trim().toLowerCase();
  let rows = model.invoices;
  if (q) {
    rows = rows.filter(
      (invoice) =>
        matches(invoice.invoiceNumber, q) || matches(invoice.customerName, q) || matches(invoice.customerMobile, q),
    );
  }
  if (params.customerId) rows = rows.filter((invoice) => invoice.customerId === params.customerId);
  switch (params.status) {
    case "unpaid":
      rows = rows.filter((invoice) => invoice.paymentStatus === "unpaid" && !invoice.isCancelled);
      break;
    case "partial":
      rows = rows.filter((invoice) => invoice.paymentStatus === "partial");
      break;
    case "paid":
      rows = rows.filter((invoice) => invoice.paymentStatus === "paid");
      break;
    case "overdue":
      rows = rows.filter((invoice) => invoice.outstandingAmount > 0 && (invoice.daysOverdue ?? 0) > 0 && !invoice.isCancelled);
      break;
    case "cancelled":
      rows = rows.filter((invoice) => invoice.isCancelled);
      break;
  }
  if (params.from) rows = rows.filter((invoice) => invoice.invoiceDate >= params.from!);
  if (params.to) rows = rows.filter((invoice) => invoice.invoiceDate <= params.to!);
  switch (params.sort) {
    case "amount":
      rows = [...rows].sort((a, b) => b.totalAmount - a.totalAmount);
      break;
    case "outstanding":
      rows = [...rows].sort((a, b) => b.outstandingAmount - a.outstandingAmount);
      break;
    default:
      rows = [...rows].sort(
        (a, b) => b.invoiceDate.localeCompare(a.invoiceDate) || b.invoiceNumber.localeCompare(a.invoiceNumber),
      );
  }
  return paginate(rows, params.page, params.pageSize ?? 20);
}

export async function getInvoice(id: string): Promise<Invoice | null> {
  const model = await getModel();
  return model.invoiceById.get(id) ?? null;
}

export async function listDispatches(params: {
  q?: string;
  page?: number;
  pageSize?: number;
  status?: string;
}): Promise<Page<Dispatch>> {
  const model = await getModel();
  const q = (params.q ?? "").trim().toLowerCase();
  let rows = [...model.dispatches].sort((a, b) => (b.dispatchDate ?? "").localeCompare(a.dispatchDate ?? ""));
  if (q) {
    rows = rows.filter(
      (dispatch) =>
        matches(dispatch.invoiceNumber, q) ||
        matches(dispatch.customerName, q) ||
        matches(dispatch.trackingNumber ?? "", q) ||
        matches(dispatch.courierCompany ?? "", q),
    );
  }
  if (params.status === "pending") rows = rows.filter((dispatch) => ["not_dispatched", "ready"].includes(dispatch.dispatchStatus));
  else if (params.status === "in_transit") rows = rows.filter((dispatch) => ["dispatched", "in_transit"].includes(dispatch.dispatchStatus));
  else if (params.status && params.status !== "all") rows = rows.filter((dispatch) => dispatch.dispatchStatus === params.status);
  return paginate(rows, params.page, params.pageSize ?? 20);
}

export async function getDispatchSummary() {
  return summarizeDispatches(await getModel());
}

export async function getDispatch(id: string): Promise<Dispatch | null> {
  const model = await getModel();
  return model.dispatches.find((dispatch) => dispatch.id === id) ?? null;
}

export async function listReminders(params: {
  status?: string;
  type?: string;
  page?: number;
  pageSize?: number;
}): Promise<Page<Reminder>> {
  const model = await getModel();
  let rows = [...model.reminders];
  if (params.status && params.status !== "all") rows = rows.filter((reminder) => reminder.status === params.status);
  if (params.type && params.type !== "all") rows = rows.filter((reminder) => reminder.type === params.type);
  const priorityRank = { urgent: 0, high: 1, normal: 2, low: 3 } as const;
  rows.sort((a, b) => {
    if (a.status !== b.status) return a.status === "pending" ? -1 : 1;
    if (a.dueAt !== b.dueAt) return a.dueAt.localeCompare(b.dueAt);
    return priorityRank[a.priority] - priorityRank[b.priority];
  });
  return paginate(rows, params.page, params.pageSize ?? 30);
}

export async function listFollowUps(params: { status?: string } = {}): Promise<FollowUp[]> {
  const model = await getModel();
  let rows = [...model.followUps];
  if (params.status && params.status !== "all") rows = rows.filter((item) => item.status === params.status);
  return rows.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
}

export async function listExpenses(params: {
  q?: string;
  category?: string;
  from?: string;
  to?: string;
  page?: number;
  pageSize?: number;
}): Promise<Page<Expense>> {
  const model = await getModel();
  let rows = [...model.expenses].sort((a, b) => b.expenseDate.localeCompare(a.expenseDate));
  const q = (params.q ?? "").trim().toLowerCase();
  if (q) rows = rows.filter((expense) => matches(expense.vendor, q) || matches(expense.reference, q) || matches(expense.notes, q));
  if (params.category && params.category !== "all") rows = rows.filter((expense) => expense.category === params.category);
  if (params.from) rows = rows.filter((expense) => expense.expenseDate >= params.from!);
  if (params.to) rows = rows.filter((expense) => expense.expenseDate <= params.to!);
  return paginate(rows, params.page, params.pageSize ?? 25);
}

export async function getExpenseSummary() {
  const model = await getModel();
  const byCategory = new Map<string, number>();
  let total = 0;
  let monthTotal = 0;
  for (const expense of model.expenses) {
    total += expense.amount;
    byCategory.set(expense.category, (byCategory.get(expense.category) ?? 0) + expense.amount);
    if (monthKey(expense.expenseDate) === currentMonth()) monthTotal += expense.amount;
  }
  return {
    total,
    monthTotal,
    byCategory: [...byCategory.entries()]
      .map(([category, amount]) => ({ category, amount }))
      .sort((a, b) => b.amount - a.amount),
  };
}

export async function listSuppliers(): Promise<Supplier[]> {
  return (await getModel()).suppliers;
}

export async function listPurchases(params: { q?: string; page?: number; pageSize?: number }): Promise<Page<PurchaseInvoice>> {
  const model = await getModel();
  let rows = [...model.purchases].sort((a, b) => b.purchaseDate.localeCompare(a.purchaseDate));
  const q = (params.q ?? "").trim().toLowerCase();
  if (q) rows = rows.filter((purchase) => matches(purchase.purchaseNumber, q) || matches(purchase.supplierName, q));
  return paginate(rows, params.page, params.pageSize ?? 20);
}

export async function listSupplierPayments(): Promise<SupplierPayment[]> {
  const model = await getModel();
  return [...model.supplierPayments].sort((a, b) => b.paymentDate.localeCompare(a.paymentDate));
}

export async function listReturns(): Promise<SalesReturn[]> {
  const model = await getModel();
  return [...model.returns].sort((a, b) => b.returnDate.localeCompare(a.returnDate));
}

export async function listNotifications(): Promise<NotificationLog[]> {
  const model = await getModel();
  return [...model.notifications].sort((a, b) => b.sentAt.localeCompare(a.sentAt));
}

export async function listSyncHistory(): Promise<SyncEntry[]> {
  return (await getModel()).syncHistory;
}

export async function getSettings(): Promise<OrgSettings> {
  return (await getModel()).company;
}

export async function getDashboard(): Promise<DashboardData> {
  const model = await getModel();
  const month = currentMonth();
  const previous = previousMonth();
  let monthSales = 0;
  let monthCollected = 0;
  let monthInvoices = 0;
  let previousMonthSales = 0;
  let totalReceivables = 0;
  let overdueAmount = 0;
  let overdueInvoices = 0;
  for (const invoice of model.invoices) {
    if (invoice.isCancelled) continue;
    const key = monthKey(invoice.invoiceDate);
    if (key === month) {
      monthSales += invoice.totalAmount;
      monthCollected += invoice.receivedAmount;
      monthInvoices += 1;
    }
    if (key === previous) previousMonthSales += invoice.totalAmount;
    if (invoice.outstandingAmount > 0) {
      totalReceivables += invoice.outstandingAmount;
      if ((invoice.daysOverdue ?? 0) > 0) {
        overdueAmount += invoice.outstandingAmount;
        overdueInvoices += 1;
      }
    }
  }
  const dispatchSummary = summarizeDispatches(model);
  const recentPayments = model.payments.slice(0, 6);
  return {
    kpis: {
      monthSales,
      previousMonthSales,
      monthCollected,
      monthInvoices,
      totalReceivables,
      overdueAmount,
      overdueInvoices,
      activeCustomers: model.customers.filter((customer) => customer.isActive).length,
      activeProducts: model.products.filter((product) => product.isActive).length,
      pendingReminders: model.reminders.filter((reminder) => reminder.status === "pending").length,
      lowStock: model.products.filter((product) => product.stock <= product.reorderLevel).length,
      openDispatches: dispatchSummary.notPacked + dispatchSummary.packed,
    },
    trend: getMonthlySeries(model, 12),
    ageing: getAgeing(model),
    recentInvoices: [...model.invoices]
      .sort((a, b) => b.invoiceDate.localeCompare(a.invoiceDate))
      .slice(0, 8),
    topCustomers: getTopCustomers(model, 6),
    topProducts: getTopProducts(model, 6),
    upcomingReminders: model.reminders
      .filter((reminder) => reminder.status === "pending")
      .sort((a, b) => a.dueAt.localeCompare(b.dueAt))
      .slice(0, 5),
    recentPayments,
    dispatchSummary,
    sync: model.syncHistory[0] ?? null,
  };
}

export async function getReports(): Promise<ReportData> {
  const model = await getModel();
  const categoryMap = new Map<string, { revenue: number; quantity: number }>();
  for (const invoice of model.invoices) {
    if (invoice.isCancelled) continue;
    for (const item of invoice.items) {
      const category = model.productById.get(item.productId)?.category || "Uncategorised";
      const agg = categoryMap.get(category) ?? { revenue: 0, quantity: 0 };
      agg.revenue += item.totalAmount;
      agg.quantity += item.quantity;
      categoryMap.set(category, agg);
    }
  }
  const modeMap = new Map<string, { amount: number; count: number }>();
  for (const payment of model.payments) {
    const mode = payment.paymentMode || "Other";
    const agg = modeMap.get(mode) ?? { amount: 0, count: 0 };
    agg.amount += payment.amount;
    agg.count += 1;
    modeMap.set(mode, agg);
  }
  const valid = model.invoices.filter((invoice) => !invoice.isCancelled);
  const sales = valid.reduce((sum, invoice) => sum + invoice.totalAmount, 0);
  const collected = valid.reduce((sum, invoice) => sum + invoice.receivedAmount, 0);
  return {
    monthly: getMonthlySeries(model, 24),
    topCustomers: getTopCustomers(model, 10),
    topProducts: getTopProducts(model, 10),
    ageing: getAgeing(model),
    categorySales: [...categoryMap.entries()]
      .map(([category, agg]) => ({ category, ...agg }))
      .sort((a, b) => b.revenue - a.revenue),
    paymentModes: [...modeMap.entries()]
      .map(([mode, agg]) => ({ mode, ...agg }))
      .sort((a, b) => b.amount - a.amount),
    totals: {
      sales,
      collected,
      outstanding: valid.reduce((sum, invoice) => sum + invoice.outstandingAmount, 0),
      invoices: valid.length,
      customers: model.customers.length,
      products: model.products.length,
      averageInvoice: valid.length ? sales / valid.length : 0,
    },
  };
}

export async function getReceivableInvoices(params: {
  q?: string;
  bucket?: string;
  page?: number;
  pageSize?: number;
}): Promise<Page<Invoice>> {
  const model = await getModel();
  let rows = model.invoices.filter((invoice) => invoice.outstandingAmount > 0 && !invoice.isCancelled);
  const q = (params.q ?? "").trim().toLowerCase();
  if (q) rows = rows.filter((invoice) => matches(invoice.invoiceNumber, q) || matches(invoice.customerName, q));
  if (params.bucket && params.bucket !== "all") {
    rows = rows.filter((invoice) => {
      const days = invoice.daysOverdue ?? 0;
      const bucket = days <= 0 ? "current" : days <= 30 ? "1-30" : days <= 60 ? "31-60" : days <= 90 ? "61-90" : "90+";
      return bucket === params.bucket;
    });
  }
  rows.sort((a, b) => (b.daysOverdue ?? 0) - (a.daysOverdue ?? 0));
  return paginate(rows, params.page, params.pageSize ?? 20);
}

export function localMode() {
  return true;
}
