import { redirect } from "next/navigation";
import { demoUser } from "@/lib/data/demo";
import type { SessionUser } from "@/lib/data/types";
import { createSupabaseServerClient, isDemoMode } from "@/lib/supabase/server";

export function demoMode(): boolean {
  return isDemoMode();
}

export async function getSessionUser(): Promise<SessionUser> {
  if (isDemoMode()) return demoUser;

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: profile } = await supabase
    .from("profiles")
    .select("id, email, full_name, role, organizations(name)")
    .eq("id", user.id)
    .maybeSingle();

  if (!profile) redirect("/onboarding");

  const org = Array.isArray(profile.organizations) ? profile.organizations[0] : profile.organizations;

  return {
    id: profile.id,
    email: profile.email ?? user.email ?? "",
    fullName: profile.full_name ?? user.email ?? "Team member",
    role: profile.role as SessionUser["role"],
    orgName: org?.name ?? "Wholesale CRM",
  };
}

export async function requirePermission(permission: Parameters<typeof import("@/lib/permissions").can>[1]) {
  const user = await getSessionUser();
  const { can } = await import("@/lib/permissions");
  if (!can(user.role, permission)) {
    throw new Error("You do not have permission to perform this action.");
  }
  return user;
}
