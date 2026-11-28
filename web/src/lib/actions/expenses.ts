"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { mutateAgentRecord } from "@/lib/agent/client";
import { requirePermission } from "@/lib/auth";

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
  await requirePermission("expenses.write");
  const parsed = schema.safeParse(Object.fromEntries(formData.entries()));
  if (!parsed.success) return;

  await mutateAgentRecord("expenses", "create", {
    category: parsed.data.category,
    expenseDate: parsed.data.expenseDate,
    amount: parsed.data.amount,
    paymentMethod: parsed.data.paymentMethod || "",
    vendor: parsed.data.vendor || "",
    reference: parsed.data.reference || "",
    notes: parsed.data.notes || "",
    sourceSystem: "crm",
  });

  revalidatePath("/expenses");
  revalidatePath("/dashboard");
}
