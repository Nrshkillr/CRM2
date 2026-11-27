"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseServerClient, isDemoMode } from "@/lib/supabase/server";

async function updateReminder(id: string, values: Record<string, unknown>) {
  if (isDemoMode() || !id) return;
  const supabase = await createSupabaseServerClient();
  await supabase.from("reminders").update(values).eq("id", id);
  revalidatePath("/reminders");
  revalidatePath("/dashboard");
}

export async function completeReminder(formData: FormData) {
  await updateReminder(String(formData.get("id") ?? ""), {
    status: "done",
    completed_at: new Date().toISOString(),
  });
}

export async function snoozeReminder(formData: FormData) {
  const due = new Date();
  due.setDate(due.getDate() + 3);
  await updateReminder(String(formData.get("id") ?? ""), {
    status: "pending",
    due_at: due.toISOString(),
  });
}

export async function dismissReminder(formData: FormData) {
  await updateReminder(String(formData.get("id") ?? ""), { status: "dismissed" });
}

export async function completeFollowUp(formData: FormData) {
  if (isDemoMode()) return;
  const id = String(formData.get("id") ?? "");
  if (!id) return;
  const supabase = await createSupabaseServerClient();
  await supabase.from("follow_up_tasks").update({ status: "done", completed_at: new Date().toISOString() }).eq("id", id);
  revalidatePath("/reminders");
}
