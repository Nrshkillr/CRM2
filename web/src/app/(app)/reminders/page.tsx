import Link from "next/link";
import { BellRing, CalendarClock, Check, Clock3, MessageSquare, RotateCcw } from "lucide-react";
import {
  Badge,
  ButtonLink,
  Card,
  CardHeader,
  EmptyState,
  PageHeader,
} from "@/components/ui/primitives";
import { StatusBadge } from "@/components/ui/status-badge";
import { demoMode } from "@/lib/auth";
import { listFollowUps, listReminders } from "@/lib/data";
import { formatDate, titleCase } from "@/lib/format";
import { cn } from "@/lib/utils";
import { completeFollowUp, completeReminder, dismissReminder, snoozeReminder } from "@/lib/actions/reminders";

export const metadata = { title: "Reminders" };

const FILTERS = [
  { key: "pending", label: "Pending" },
  { key: "done", label: "Completed" },
  { key: "all", label: "All" },
];

const priorityStyles: Record<string, string> = {
  urgent: "border-l-rose-500",
  high: "border-l-amber-500",
  normal: "border-l-brand-400",
  low: "border-l-ink-300",
};

export default async function RemindersPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const params = await searchParams;
  const status = params.status ?? "pending";
  const [reminders, followUps] = await Promise.all([
    listReminders({ status, pageSize: 50 }),
    listFollowUps({ status: "open" }),
  ]);
  const readOnly = demoMode();

  return (
    <div>
      <PageHeader
        eyebrow="Automation"
        title="Reminders & follow-ups"
        description="Payment chases, dispatch checks and customer follow-ups — generated from live balances and kept in one queue."
        actions={
          <>
            <ButtonLink href="/credit" variant="secondary">
              <RotateCcw className="h-4 w-4" /> Review receivables
            </ButtonLink>
            <ButtonLink href="/communications" variant="primary">
              <MessageSquare className="h-4 w-4" /> Message templates
            </ButtonLink>
          </>
        }
      />

      {readOnly ? (
        <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-[11px] text-amber-900">
          Demo mode is read-only. Connect Supabase to complete, snooze and create reminders.
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-3">
        <Card className="p-4">
          <p className="text-[11px] text-ink-500">Pending reminders</p>
          <p className="tabular mt-1 text-xl font-semibold text-ink-900">
            {status === "pending" ? reminders.total : "—"}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] text-ink-500">Open follow-ups</p>
          <p className="tabular mt-1 text-xl font-semibold text-ink-900">{followUps.length}</p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] text-ink-500">Overdue actions</p>
          <p className="tabular mt-1 text-xl font-semibold text-rose-600">
            {reminders.items.filter((r) => r.status === "pending" && r.dueAt < new Date().toISOString().slice(0, 10)).length}
          </p>
        </Card>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <div className="flex items-center gap-1 border-b border-ink-100 px-4 pt-3">
            {FILTERS.map((filter) => (
              <Link
                key={filter.key}
                href={`/reminders?status=${filter.key}`}
                className={cn(
                  "rounded-t-lg border-b-2 px-3 py-2 text-xs font-medium",
                  status === filter.key
                    ? "border-brand-600 text-brand-700"
                    : "border-transparent text-ink-500 hover:text-ink-800",
                )}
              >
                {filter.label}
              </Link>
            ))}
            <span className="ml-auto pb-2 text-[10px] text-ink-400">{reminders.total} records</span>
          </div>

          {reminders.items.length === 0 ? (
            <EmptyState icon={Check} title="Queue is clear" description="No reminders match this view." />
          ) : (
            <ul className="divide-y divide-ink-100">
              {reminders.items.map((reminder) => (
                <li
                  key={reminder.id}
                  className={cn("border-l-2 px-5 py-4", priorityStyles[reminder.priority] ?? "border-l-ink-200")}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-xs font-semibold text-ink-900">{reminder.title}</p>
                        <StatusBadge status={reminder.status} kind="reminder" />
                        <Badge tone={reminder.priority === "urgent" ? "danger" : reminder.priority === "high" ? "warning" : "neutral"}>
                          {reminder.priority}
                        </Badge>
                      </div>
                      <p className="mt-1 max-w-xl text-[11px] leading-relaxed text-ink-500">{reminder.message}</p>
                      <div className="mt-2 flex flex-wrap items-center gap-3 text-[10px] text-ink-400">
                        <span className="inline-flex items-center gap-1">
                          <CalendarClock className="h-3 w-3" /> {formatDate(reminder.dueAt)}
                        </span>
                        <span>{titleCase(reminder.type)}</span>
                        <span>{reminder.assignedTo || "Unassigned"}</span>
                      </div>
                    </div>
                    {reminder.status === "pending" && !readOnly ? (
                      <div className="flex items-center gap-1.5 no-print">
                        <form action={completeReminder}>
                          <input type="hidden" name="id" value={reminder.id} />
                          <button
                            type="submit"
                            className="inline-flex h-7 items-center gap-1 rounded-md bg-emerald-50 px-2 text-[10px] font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-200 hover:bg-emerald-100"
                          >
                            <Check className="h-3 w-3" /> Done
                          </button>
                        </form>
                        <form action={snoozeReminder}>
                          <input type="hidden" name="id" value={reminder.id} />
                          <button
                            type="submit"
                            className="inline-flex h-7 items-center gap-1 rounded-md border border-ink-200 bg-white px-2 text-[10px] font-medium text-ink-600 hover:bg-ink-50"
                          >
                            <Clock3 className="h-3 w-3" /> +3d
                          </button>
                        </form>
                        <form action={dismissReminder}>
                          <input type="hidden" name="id" value={reminder.id} />
                          <button type="submit" className="h-7 rounded-md px-1.5 text-[10px] text-ink-400 hover:text-rose-600">
                            Dismiss
                          </button>
                        </form>
                      </div>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <CardHeader title="Open follow-ups" description="Customer conversations owned by the sales team." />
          {followUps.length === 0 ? (
            <EmptyState icon={BellRing} title="No follow-ups" description="New customer tasks will appear here." />
          ) : (
            <ul className="divide-y divide-ink-100">
              {followUps.map((task) => (
                <li key={task.id} className="px-5 py-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-medium text-ink-800">{task.title}</p>
                      <p className="mt-0.5 text-[10px] text-ink-400">
                        {task.entityLabel || "Customer"} · due {formatDate(task.dueDate)}
                      </p>
                    </div>
                    <Badge tone={task.priority === "urgent" ? "danger" : task.priority === "high" ? "warning" : "neutral"}>
                      {task.priority}
                    </Badge>
                  </div>
                  <div className="mt-2 flex items-center justify-between">
                    <span className="text-[10px] text-ink-400">{task.assignedTo || "Unassigned"}</span>
                    {!readOnly ? (
                      <form action={completeFollowUp}>
                        <input type="hidden" name="id" value={task.id} />
                        <button type="submit" className="text-[10px] font-semibold text-brand-700 hover:text-brand-800">
                          Mark done
                        </button>
                      </form>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
