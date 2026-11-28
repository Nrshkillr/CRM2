"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { mutateAgentRecord } from "@/lib/agent/client";
import { requirePermission } from "@/lib/auth";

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
  await requirePermission("dispatch.write");
  const parsed = schema.safeParse(Object.fromEntries(formData.entries()));
  if (!parsed.success) return;
  const values = parsed.data;

  await mutateAgentRecord("dispatches", "update", {
    id: values.id,
    packingStatus: values.packing_status,
    dispatchStatus: values.dispatch_status,
    courierCompany: values.courier_company || "",
    trackingNumber: values.tracking_number || "",
    dispatchDate: values.dispatch_date || "",
    expectedDeliveryDate: values.expected_delivery_date || "",
    actualDeliveryDate:
      values.actual_delivery_date || (values.dispatch_status === "delivered" ? new Date().toISOString().slice(0, 10) : ""),
    weightKg: values.weight_kg ? Number(values.weight_kg) : 0,
    freightCost: values.freight_cost ? Number(values.freight_cost) : 0,
    remarks: values.remarks || "",
  });

  revalidatePath("/dispatches");
  revalidatePath(`/dispatches/${values.id}`);
  revalidatePath("/dashboard");
}
