"use server";

import { revalidatePath } from "next/cache";
import { mutateAgentRecord } from "@/lib/agent/client";
import { requirePermission } from "@/lib/auth";

async function updateReminder(id: string, values: Record<string, unknown>) {
  await requirePermission("reminders.write");
  if (!id) return;
  await mutateAgentRecord("reminders", "update", { id, ...values });
  revalidatePath("/reminders");
  revalidatePath("/dashboard");
}

export async function completeReminder(formData: FormData) {
  await updateReminder(String(formData.get("id") ?? ""), {
    status: "done",
    completedAt: new Date().toISOString(),
  });
}

export async function snoozeReminder(formData: FormData) {
  const due = new Date();
  due.setDate(due.getDate() + 3);
  await updateReminder(String(formData.get("id") ?? ""), {
    status: "pending",
    dueAt: due.toISOString(),
  });
}

export async function dismissReminder(formData: FormData) {
  await updateReminder(String(formData.get("id") ?? ""), { status: "dismissed" });
}

export async function completeFollowUp(formData: FormData) {
  await requirePermission("reminders.write");
  const id = String(formData.get("id") ?? "");
  if (!id) return;
  await mutateAgentRecord("follow_ups", "update", {
    id,
    status: "done",
    completedAt: new Date().toISOString(),
  });
  revalidatePath("/reminders");
}
