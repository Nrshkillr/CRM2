import { Badge, type Tone } from "@/components/ui/primitives";
import { titleCase } from "@/lib/format";

const paymentTones: Record<string, Tone> = {
  paid: "success",
  partial: "warning",
  unpaid: "danger",
  overpaid: "info",
};

const dispatchTones: Record<string, Tone> = {
  not_dispatched: "neutral",
  not_packed: "neutral",
  packed: "info",
  ready: "brand",
  dispatched: "brand",
  in_transit: "warning",
  delivered: "success",
  failed: "danger",
  returned: "purple",
};

const reminderTones: Record<string, Tone> = {
  pending: "warning",
  done: "success",
  dismissed: "neutral",
  snoozed: "info",
  open: "warning",
  in_progress: "info",
  cancelled: "neutral",
  approved: "success",
  refunded: "brand",
  rejected: "danger",
  success: "success",
  warning: "warning",
  failed: "danger",
  queued: "info",
  sent: "success",
};

const labels: Record<string, string> = {
  not_dispatched: "Not dispatched",
  not_packed: "Not packed",
  in_transit: "In transit",
  payment_followup: "Payment follow-up",
  dispatch_followup: "Dispatch follow-up",
  open: "Open",
  in_progress: "In progress",
};

export function StatusBadge({ status, kind = "payment" }: { status: string; kind?: "payment" | "dispatch" | "reminder" | "generic" }) {
  const tone =
    kind === "payment"
      ? paymentTones[status]
      : kind === "dispatch"
        ? dispatchTones[status]
        : reminderTones[status] ?? "neutral";
  return (
    <Badge tone={tone ?? "neutral"} dot>
      {labels[status] ?? titleCase(status)}
    </Badge>
  );
}
