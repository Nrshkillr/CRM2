import type { SessionUser } from "@/lib/data/types";
import { can, type Permission } from "@/lib/permissions";

const LOCAL_OPERATOR: SessionUser = {
  id: "local-operator",
  email: "operator@tradebook.local",
  fullName: "Local administrator",
  role: "owner",
  orgName: "Wholesale CRM",
};

export async function getSessionUser(): Promise<SessionUser> {
  return LOCAL_OPERATOR;
}

export async function requirePermission(permission: Permission): Promise<SessionUser> {
  if (!can(LOCAL_OPERATOR.role, permission)) {
    throw new Error("You do not have permission to perform this action.");
  }
  return LOCAL_OPERATOR;
}
