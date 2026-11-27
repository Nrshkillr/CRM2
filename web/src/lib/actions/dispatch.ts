"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createSupabaseServerClient, isDemoMode } from "@/lib/supabase/server";

const schema = z.object({
  id: z.string().min(1),
  packing_status: z.enum(["not_packed", "packed", "ready"]),
  dispatch_status: z.enum(["not_dispatched", "ready", "dispatched", "in_transit", "delivered", "failed", "returned"]),
  courier_company: z.string().max(120).optional(),
  tracking_number: z.string().max(120).optional(),
  dispatch_date: z.string().optional(),
  expected_delivery_date: z.string().optional(),
  actual_delivery_date: z.string().optional(),
  weight_kg: z.string().optional(),
  freight_cost: z.string().optional(),
  remarks: z.string().max(2000).optional(),
});

export async function updateDispatch(formData: FormData) {
  if (isDemoMode()) return;
  const parsed = schema.safeParse(Object.fromEntries(formData.entries()));
  if (!parsed.success) return;
  const values = parsed.data;
  const supabase = await createSupabaseServerClient();
  await supabase
    .from("dispatches")
    .update({
      packing_status: values.packing_status,
      dispatch_status: values.dispatch_status,
      courier_company: values.courier_company || null,
      tracking_number: values.tracking_number || null,
      dispatch_date: values.dispatch_date || null,
      expected_delivery_date: values.expected_delivery_date || null,
      actual_delivery_date:
        values.actual_delivery_date || (values.dispatch_status === "delivered" ? new Date().toISOString().slice(0, 10) : null),
      weight_kg: values.weight_kg ? Number(values.weight_kg) : null,
      freight_cost: values.freight_cost ? Number(values.freight_cost) : 0,
      remarks: values.remarks || null,
    })
    .eq("id", values.id);
  revalidatePath("/dispatches");
  revalidatePath(`/dispatches/${values.id}`);
  revalidatePath("/dashboard");
}
