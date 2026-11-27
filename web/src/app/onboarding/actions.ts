"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient, isDemoMode } from "@/lib/supabase/server";

export type OnboardingState = { error?: string } | null;

const schema = z.object({
  orgName: z.string().min(2, "Organisation name is too short").max(120),
  fullName: z.string().min(2, "Enter your name").max(120),
});

function slugify(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 48) || "workspace"
  );
}

export async function createWorkspace(_prev: OnboardingState, formData: FormData): Promise<OnboardingState> {
  if (isDemoMode()) redirect("/dashboard");

  const parsed = schema.safeParse({
    orgName: formData.get("orgName"),
    fullName: formData.get("fullName"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the form." };

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const admin = createSupabaseAdminClient();
  if (!admin) {
    return { error: "SUPABASE_SERVICE_ROLE_KEY is not configured on the server, so the workspace cannot be created." };
  }

  const { error } = await admin.rpc("bootstrap_organisation", {
    p_user_id: user.id,
    p_email: user.email ?? "",
    p_full_name: parsed.data.fullName,
    p_org_name: parsed.data.orgName,
    p_org_slug: `${slugify(parsed.data.orgName)}-${Math.random().toString(36).slice(2, 6)}`,
  });
  if (error) return { error: error.message };

  redirect("/dashboard");
}
