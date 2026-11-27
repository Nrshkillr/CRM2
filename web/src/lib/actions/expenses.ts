"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createSupabaseServerClient, isDemoMode } from "@/lib/supabase/server";
import { can } from "@/lib/permissions";
import type { SessionUser } from "@/lib/data/types";

const schema = z.object({
  category: z.enum(["courier", "transport", "packaging", "loading", "staff", "rent", "utilities", "other"]),
  expenseDate: z.string().min(10),
  amount: z.coerce.number().positive(),
  paymentMethod: z.string().max(40).optional(),
  vendor: z.string().max(160).optional(),
  reference: z.string().max(80).optional(),
  notes: z.string().max(2000).optional(),
});

export async function createExpense(formData: FormData): Promise<void> {
  if (isDemoMode()) return;
  const parsed = schema.safeParse(Object.fromEntries(formData.entries()));
  if (!parsed.success) return;

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;

  const { data: profile } = await supabase
    .from("profiles")
    .select("org_id, role")
    .eq("id", user.id)
    .maybeSingle();
  if (!profile?.org_id) return;
  if (!can(profile.role as SessionUser["role"], "expenses.write")) return;

  const values = parsed.data;
  const { error } = await supabase.from("expenses").insert({
    org_id: profile.org_id,
    category: values.category,
    expense_date: values.expenseDate,
    amount: values.amount,
    payment_method: values.paymentMethod || null,
    vendor: values.vendor || null,
    reference: values.reference || null,
    notes: values.notes || null,
    source_system: "crm",
    created_by: user.id,
  });
  if (error) return;

  revalidatePath("/expenses");
  revalidatePath("/dashboard");
}
