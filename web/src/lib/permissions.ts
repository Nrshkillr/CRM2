import type { SessionUser } from "@/lib/data/types";

export type Permission =
  | "customers.write"
  | "sales.write"
  | "payments.write"
  | "dispatch.write"
  | "purchases.write"
  | "expenses.write"
  | "reminders.write"
  | "settings.write"
  | "team.write"
  | "reports.view";

const MATRIX: Record<SessionUser["role"], Permission[]> = {
  owner: [
    "customers.write",
    "sales.write",
    "payments.write",
    "dispatch.write",
    "purchases.write",
    "expenses.write",
    "reminders.write",
    "settings.write",
    "team.write",
    "reports.view",
  ],
  admin: [
    "customers.write",
    "sales.write",
    "payments.write",
    "dispatch.write",
    "purchases.write",
    "expenses.write",
    "reminders.write",
    "settings.write",
    "team.write",
    "reports.view",
  ],
  manager: [
    "customers.write",
    "sales.write",
    "payments.write",
    "dispatch.write",
    "purchases.write",
    "expenses.write",
    "reminders.write",
    "reports.view",
  ],
  accountant: ["payments.write", "purchases.write", "expenses.write", "reports.view"],
  sales: ["customers.write", "reminders.write"],
  dispatch: ["dispatch.write"],
  viewer: [],
};

export function can(role: SessionUser["role"] | undefined, permission: Permission): boolean {
  if (!role) return false;
  return MATRIX[role]?.includes(permission) ?? false;
}

export function roleLabel(role: string): string {
  return role
    .replace(/_/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
}
