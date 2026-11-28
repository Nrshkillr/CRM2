import "server-only";
import * as local from "./local-agent";

export const listCustomers = local.listCustomers;
export const getCustomer = local.getCustomer;
export const listProducts = local.listProducts;
export const getProductCategories = local.getProductCategories;
export const listInvoices = local.listInvoices;
export const getInvoice = local.getInvoice;
export const listDispatches = local.listDispatches;
export const getDispatchSummary = local.getDispatchSummary;
export const getDispatch = local.getDispatch;
export const listReminders = local.listReminders;
export const listFollowUps = local.listFollowUps;
export const listExpenses = local.listExpenses;
export const getExpenseSummary = local.getExpenseSummary;
export const listSuppliers = local.listSuppliers;
export const listPurchases = local.listPurchases;
export const listSupplierPayments = local.listSupplierPayments;
export const listReturns = local.listReturns;
export const listNotifications = local.listNotifications;
export const listSyncHistory = local.listSyncHistory;
export const getSettings = local.getSettings;
export const getDashboard = local.getDashboard;
export const getReports = local.getReports;
export const getReceivableInvoices = local.getReceivableInvoices;

export type {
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
