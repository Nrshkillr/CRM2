export type Page<T> = {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
};

export type Customer = {
  id: string;
  sourceId: string;
  name: string;
  contactPerson: string;
  mobile: string;
  whatsapp?: string | null;
  email: string;
  gstin: string;
  pan?: string;
  city: string;
  state: string;
  pincode: string;
  billingAddress?: string;
  creditLimit: number;
  paymentTermsDays: number;
  openingBalance: number;
  customerType: string;
  category: string;
  assignedTo?: string;
  notes?: string;
  isActive: boolean;
  createdAt?: string;
};

export type CustomerStats = {
  invoiceCount: number;
  totalSales: number;
  received: number;
  outstanding: number;
  overdue: number;
  lastInvoiceDate?: string;
  firstInvoiceDate?: string;
};

export type Product = {
  id: string;
  sourceId: string;
  sku: string;
  name: string;
  description: string;
  category: string;
  brand: string;
  unit: string;
  hsnCode: string;
  purchaseRate: number;
  salesRate: number;
  wholesaleRate: number;
  mrp: number;
  stock: number;
  reorderLevel: number;
  isActive: boolean;
  quantitySold?: number;
  revenue?: number;
};

export type InvoiceItem = {
  id: string;
  productId: string;
  sku: string;
  name: string;
  quantity: number;
  freeQuantity: number;
  unit: string;
  rate: number;
  discountAmount: number;
  discountPercent: number;
  taxableAmount: number;
  taxRate: number;
  taxAmount: number;
  totalAmount: number;
};

export type Payment = {
  id: string;
  invoiceId: string;
  invoiceNumber: string;
  customerId: string;
  customerName?: string;
  amount: number;
  paymentDate: string;
  paymentMode: string;
  reference: string;
  notes: string;
};

export type Invoice = {
  id: string;
  sourceId: string;
  invoiceNumber: string;
  invoiceDate: string;
  dueDate: string | null;
  customerId: string;
  customerName: string;
  customerMobile?: string;
  customerCity?: string;
  billingAddress: string;
  shippingAddress: string;
  taxableAmount: number;
  taxAmount: number;
  freightAmount: number;
  roundOff: number;
  totalAmount: number;
  receivedAmount: number;
  returnAmount: number;
  outstandingAmount: number;
  paymentStatus: "paid" | "partial" | "unpaid" | "overpaid";
  sourceStatus: string;
  internalNotes?: string;
  isCancelled: boolean;
  items: InvoiceItem[];
  payments: Payment[];
  daysOverdue?: number;
};

export type LedgerEntry = {
  date: string;
  type: "opening" | "invoice" | "payment" | "return" | "adjustment";
  description: string;
  reference?: string;
  debit: number;
  credit: number;
  balance: number;
};

export type CustomerDetail = {
  customer: Customer;
  stats: CustomerStats;
  invoices: Invoice[];
  payments: Payment[];
  ledger: LedgerEntry[];
  addresses: { label: string; line: string; city: string; state: string; pincode: string; isDefault: boolean }[];
};

export type Supplier = {
  id: string;
  sourceId: string;
  name: string;
  contactPerson: string;
  mobile: string;
  email: string;
  gstin: string;
  city: string;
  state: string;
  creditLimit: number;
  paymentTerms: string;
  openingBalance: number;
  isActive: boolean;
  outstanding?: number;
  purchaseCount?: number;
  lastPurchaseDate?: string;
};

export type PurchaseInvoice = {
  id: string;
  purchaseNumber: string;
  purchaseDate: string;
  dueDate: string | null;
  supplierId: string;
  supplierName: string;
  taxableAmount: number;
  taxAmount: number;
  totalAmount: number;
  paidAmount: number;
  outstandingAmount: number;
  paymentStatus: string;
  items: {
    id: string;
    productId: string;
    sku: string;
    name: string;
    quantity: number;
    unit: string;
    rate: number;
    taxRate: number;
    taxAmount: number;
    totalAmount: number;
  }[];
};

export type SupplierPayment = {
  id: string;
  supplierId: string;
  supplierName: string;
  purchaseId: string;
  purchaseNumber: string;
  amount: number;
  paymentDate: string;
  paymentMode: string;
  reference: string;
};

export type SalesReturn = {
  id: string;
  returnNumber: string;
  returnDate: string;
  invoiceId: string;
  invoiceNumber: string;
  customerId: string;
  customerName: string;
  reason: string;
  totalAmount: number;
  refundAmount: number;
  status: "open" | "approved" | "refunded" | "rejected";
};

export type DispatchStatus =
  | "not_dispatched"
  | "ready"
  | "dispatched"
  | "in_transit"
  | "delivered"
  | "failed"
  | "returned";

export type Dispatch = {
  id: string;
  invoiceId: string;
  invoiceNumber: string;
  customerId: string;
  customerName: string;
  city: string;
  packingStatus: "not_packed" | "packed" | "ready";
  dispatchStatus: DispatchStatus;
  courierCompany?: string | null;
  trackingNumber?: string | null;
  parcelsCount: number;
  weightKg?: number | null;
  freightCost: number;
  dispatchDate?: string | null;
  expectedDeliveryDate?: string | null;
  actualDeliveryDate?: string | null;
  remarks?: string;
};

export type Reminder = {
  id: string;
  type: string;
  title: string;
  entityType: string;
  entityId: string;
  entityLabel: string;
  message: string;
  dueAt: string;
  status: "pending" | "done" | "dismissed" | "snoozed";
  priority: "low" | "normal" | "high" | "urgent";
  assignedTo: string;
  createdAt: string;
};

export type FollowUp = {
  id: string;
  title: string;
  entityType: string;
  entityId: string;
  entityLabel: string;
  dueDate: string;
  status: "open" | "in_progress" | "done" | "cancelled";
  priority: "low" | "normal" | "high" | "urgent";
  assignedTo: string;
  notes: string;
};

export type Expense = {
  id: string;
  category: string;
  expenseDate: string;
  amount: number;
  paymentMethod: string;
  vendor: string;
  reference: string;
  notes: string;
};

export type NotificationLog = {
  id: string;
  channel: string;
  recipient: string;
  subject: string;
  body: string;
  status: string;
  sentAt: string;
  entityId: string;
  channelLabel: string;
};

export type SyncEntry = {
  id: string;
  file: string;
  folder: string;
  status: string;
  customers: number;
  products: number;
  invoices: number;
  payments: number;
  durationSeconds: number;
  syncedAt: string;
  checksum: string;
  message?: string;
};

export type MonthlyPoint = {
  month: string;
  label: string;
  sales: number;
  collected: number;
  invoices: number;
};

export type AgeingBucket = {
  bucket: "current" | "1-30" | "31-60" | "61-90" | "90+";
  amount: number;
  invoices: number;
};

export type DashboardData = {
  kpis: {
    monthSales: number;
    previousMonthSales: number;
    monthCollected: number;
    monthInvoices: number;
    totalReceivables: number;
    overdueAmount: number;
    overdueInvoices: number;
    activeCustomers: number;
    activeProducts: number;
    pendingReminders: number;
    lowStock: number;
    openDispatches: number;
  };
  trend: MonthlyPoint[];
  ageing: AgeingBucket[];
  recentInvoices: Invoice[];
  topCustomers: { id: string; name: string; city: string; sales: number; outstanding: number; invoices: number }[];
  topProducts: { id: string; name: string; sku: string; quantity: number; revenue: number }[];
  upcomingReminders: Reminder[];
  recentPayments: Payment[];
  dispatchSummary: { notPacked: number; packed: number; inTransit: number; delivered: number; failed: number };
  sync: SyncEntry | null;
};

export type ReportData = {
  monthly: MonthlyPoint[];
  topCustomers: DashboardData["topCustomers"];
  topProducts: DashboardData["topProducts"];
  ageing: AgeingBucket[];
  categorySales: { category: string; revenue: number; quantity: number }[];
  paymentModes: { mode: string; amount: number; count: number }[];
  totals: {
    sales: number;
    collected: number;
    outstanding: number;
    invoices: number;
    customers: number;
    products: number;
    averageInvoice: number;
  };
};

export type OrgSettings = {
  companyName: string;
  gstin: string;
  address: string;
  city: string;
  state: string;
  pincode: string;
  phone: string;
  email: string;
  booksFrom: string;
};

export type SessionUser = {
  id: string;
  email: string;
  fullName: string;
  role: "owner" | "admin" | "manager" | "accountant" | "sales" | "dispatch" | "viewer";
  orgName: string;
};

export type ListParams = {
  q?: string;
  page?: number;
  pageSize?: number;
  status?: string;
  category?: string;
  from?: string;
  to?: string;
  sort?: string;
};
