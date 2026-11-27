import "server-only";
import { isDemoMode } from "@/lib/supabase/server";
import * as demo from "./demo";
import * as sb from "./supabase-repo";
import type {
  Customer,
  CustomerDetail,
  CustomerStats,
  DashboardData,
  Dispatch,
  Expense,
  FollowUp,
  Invoice,
  NotificationLog,
  OrgSettings,
  Page,
  Product,
  PurchaseInvoice,
  Reminder,
  ReportData,
  SalesReturn,
  Supplier,
  SupplierPayment,
  SyncEntry,
} from "./types";

export const demoMode = isDemoMode();

export async function listCustomers(params: Parameters<typeof demo.listCustomers>[0]): Promise<Page<Customer & { stats: CustomerStats }>> {
  return demoMode ? demo.listCustomers(params) : sb.sbListCustomers(params);
}

export async function getCustomer(id: string): Promise<CustomerDetail | null> {
  return demoMode ? demo.getCustomer(id) : sb.sbGetCustomer(id);
}

export async function listProducts(params: Parameters<typeof demo.listProducts>[0]): Promise<Page<Product>> {
  return demoMode ? demo.listProducts(params) : sb.sbListProducts(params);
}

export async function getProductCategories(): Promise<string[]> {
  return demoMode ? demo.getProductCategories() : sb.sbProductCategories();
}

export async function listInvoices(params: Parameters<typeof demo.listInvoices>[0]): Promise<Page<Invoice>> {
  return demoMode ? demo.listInvoices(params) : sb.sbListInvoices(params);
}

export async function getInvoice(id: string): Promise<Invoice | null> {
  return demoMode ? demo.getInvoice(id) : sb.sbGetInvoice(id);
}

export async function listDispatches(params: Parameters<typeof demo.listDispatches>[0]): Promise<Page<Dispatch>> {
  return demoMode ? demo.listDispatches(params) : sb.sbListDispatches(params);
}

export async function getDispatchSummary() {
  return demoMode ? demo.getDispatchSummary() : sb.sbDispatchSummary();
}

export async function getDispatch(id: string): Promise<Dispatch | null> {
  return demoMode ? demo.getDispatch(id) : sb.sbGetDispatch(id);
}

export async function listReminders(params: Parameters<typeof demo.listReminders>[0]): Promise<Page<Reminder>> {
  return demoMode ? demo.listReminders(params) : sb.sbListReminders(params);
}

export async function listFollowUps(params: Parameters<typeof demo.listFollowUps>[0] = {}): Promise<FollowUp[]> {
  return demoMode ? demo.listFollowUps(params) : sb.sbListFollowUps(params);
}

export async function listExpenses(params: Parameters<typeof demo.listExpenses>[0]): Promise<Page<Expense>> {
  return demoMode ? demo.listExpenses(params) : sb.sbListExpenses(params);
}

export async function getExpenseSummary() {
  return demoMode ? demo.getExpenseSummary() : sb.sbExpenseSummary();
}

export async function listSuppliers(): Promise<Supplier[]> {
  return demoMode ? demo.listSuppliers() : sb.sbListSuppliers();
}

export async function listPurchases(params: Parameters<typeof demo.listPurchases>[0]): Promise<Page<PurchaseInvoice>> {
  return demoMode ? demo.listPurchases(params) : sb.sbListPurchases(params);
}

export async function listSupplierPayments(): Promise<SupplierPayment[]> {
  return demoMode ? demo.listSupplierPayments() : sb.sbListSupplierPayments();
}

export async function listReturns(): Promise<SalesReturn[]> {
  return demoMode ? demo.listReturns() : sb.sbListReturns();
}

export async function listNotifications(): Promise<NotificationLog[]> {
  return demoMode ? demo.listNotifications() : sb.sbListNotifications();
}

export async function listSyncHistory(): Promise<SyncEntry[]> {
  return demoMode ? demo.listSyncHistory() : sb.sbSyncHistory();
}

export async function getSettings(): Promise<OrgSettings> {
  return demoMode ? demo.getSettings() : sb.sbGetSettings();
}

export async function getDashboard(): Promise<DashboardData> {
  return demoMode ? demo.getDashboard() : sb.sbGetDashboard();
}

export async function getReports(): Promise<ReportData> {
  return demoMode ? demo.getReports() : sb.sbGetReports();
}

export async function getReceivableInvoices(params: Parameters<typeof demo.getReceivableInvoices>[0]): Promise<Page<Invoice>> {
  return demoMode ? demo.getReceivableInvoices(params) : sb.sbGetReceivableInvoices(params);
}

export function getDemoMeta() {
  return demo.getDemoMeta();
}

export type {
  Customer,
  CustomerDetail,
  CustomerStats,
  DashboardData,
  Dispatch,
  Expense,
  FollowUp,
  Invoice,
  NotificationLog,
  OrgSettings,
  Page,
  Product,
  PurchaseInvoice,
  Reminder,
  ReportData,
  SalesReturn,
  Supplier,
  SupplierPayment,
  SyncEntry,
};
