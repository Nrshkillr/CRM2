import Link from "next/link";
import { BellRing, Mail, MessageCircle, MessageSquare, Send, Smartphone } from "lucide-react";
import {
  Badge,
  ButtonLink,
  Card,
  CardHeader,
  EmptyState,
  PageHeader,
  TableShell,
  tdClass,
  thClass,
} from "@/components/ui/primitives";
import { StatusBadge } from "@/components/ui/status-badge";
import { listNotifications } from "@/lib/data";
import { formatDate, formatNumber, titleCase } from "@/lib/format";
import { cn } from "@/lib/utils";

export const metadata = { title: "Communications" };

const CHANNEL_ICONS: Record<string, typeof Mail> = {
  whatsapp: MessageCircle,
  sms: Smartphone,
  email: Mail,
};

const TEMPLATES = [
  {
    name: "Payment reminder",
    channel: "WhatsApp",
    tone: "brand" as const,
    body: "Dear {{customer}}, invoice {{invoice}} for {{amount}} is due on {{due_date}}. Kindly arrange payment. — {{company}}",
  },
  {
    name: "Overdue follow-up",
    channel: "WhatsApp",
    tone: "warning" as const,
    body: "Dear {{customer}}, invoice {{invoice}} is {{days}} days overdue with a balance of {{amount}}. Please let us know the payment status.",
  },
  {
    name: "Dispatch update",
    channel: "SMS",
    tone: "info" as const,
    body: "Dear {{customer}}, your order against {{invoice}} has been dispatched via {{courier}}. Tracking: {{tracking}}.",
  },
  {
    name: "Delivery confirmation",
    channel: "WhatsApp",
    tone: "success" as const,
    body: "Dear {{customer}}, your parcel against {{invoice}} was delivered on {{date}}. Thank you for your business.",
  },
];

export default async function CommunicationsPage() {
  const notifications = await listNotifications();
  const channels = new Map<string, { count: number; sent: number; failed: number }>();
  for (const notification of notifications) {
    const stat = channels.get(notification.channel) ?? { count: 0, sent: 0, failed: 0 };
    stat.count += 1;
    if (notification.status === "sent") stat.sent += 1;
    if (notification.status === "failed") stat.failed += 1;
    channels.set(notification.channel, stat);
  }

  return (
    <div>
      <PageHeader
        eyebrow="Workspace"
        title="Communications"
        description="Every payment reminder, dispatch update and customer message sent from the CRM, with delivery status."
        actions={
          <>
            <ButtonLink href="/reminders" variant="secondary">
              <BellRing className="h-4 w-4" /> Reminder queue
            </ButtonLink>
            <ButtonLink href="/credit" variant="primary">
              <Send className="h-4 w-4" /> Collect payments
            </ButtonLink>
          </>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: "Messages logged", value: formatNumber(notifications.length), icon: MessageSquare, tone: "text-ink-900" },
          { label: "Delivered", value: formatNumber(notifications.filter((n) => n.status === "sent").length), icon: Send, tone: "text-emerald-700" },
          { label: "Failed", value: formatNumber(notifications.filter((n) => n.status === "failed").length), icon: BellRing, tone: "text-rose-600" },
          { label: "Channels", value: String(channels.size), icon: Mail, tone: "text-ink-900" },
        ].map((item) => (
          <Card key={item.label} className="flex items-center gap-3 p-4">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-ink-100 text-ink-500">
              <item.icon className="h-4 w-4" />
            </span>
            <div>
              <p className="text-[11px] text-ink-500">{item.label}</p>
              <p className={cn("tabular text-lg font-semibold", item.tone)}>{item.value}</p>
            </div>
          </Card>
        ))}
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader
            title="Message log"
            description="Outbound messages recorded against invoices and customers."
            action={<Badge tone="brand">Audit trail</Badge>}
          />
          {notifications.length === 0 ? (
            <EmptyState
              icon={MessageSquare}
              title="No messages yet"
              description="Reminders sent from the CRM will be logged here with delivery status."
            />
          ) : (
            <TableShell>
              <thead className="bg-ink-50/70">
                <tr>
                  <th className={thClass}>Channel</th>
                  <th className={thClass}>Recipient</th>
                  <th className={thClass}>Subject</th>
                  <th className={thClass}>Related to</th>
                  <th className={thClass}>Sent</th>
                  <th className={thClass}>Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-100">
                {notifications.map((notification) => {
                  const Icon = CHANNEL_ICONS[notification.channel] ?? Mail;
                  return (
                    <tr key={notification.id} className="hover:bg-ink-50/60">
                      <td className={tdClass}>
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-700">
                          <Icon className="h-3.5 w-3.5 text-ink-400" /> {titleCase(notification.channel)}
                        </span>
                      </td>
                      <td className={cn(tdClass, "font-mono text-[10px] text-ink-600")}>{notification.recipient || "—"}</td>
                      <td className={tdClass}>
                        <p className="max-w-[220px] truncate text-xs font-medium text-ink-800">{notification.subject}</p>
                        <p className="max-w-[260px] truncate text-[10px] text-ink-400">{notification.body}</p>
                      </td>
                      <td className={tdClass}>
                        {notification.entityId?.startsWith("inv-") ? (
                          <Link href={`/sales/${notification.entityId}`} className="text-xs font-medium text-brand-700">
                            {notification.channelLabel || "Invoice"}
                          </Link>
                        ) : (
                          <span className="text-xs text-ink-500">{notification.channelLabel || "—"}</span>
                        )}
                      </td>
                      <td className={cn(tdClass, "text-xs text-ink-500")}>{formatDate(notification.sentAt)}</td>
                      <td className={tdClass}>
                        <StatusBadge status={notification.status} kind="reminder" />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </TableShell>
          )}
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader title="Channel mix" description="Messages by delivery channel." />
            <ul className="divide-y divide-ink-100">
              {[...channels.entries()].map(([channel, stat]) => {
                const Icon = CHANNEL_ICONS[channel] ?? Mail;
                return (
                  <li key={channel} className="flex items-center gap-3 px-5 py-3">
                    <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
                      <Icon className="h-4 w-4" />
                    </span>
                    <div className="flex-1">
                      <p className="text-xs font-medium text-ink-800">{titleCase(channel)}</p>
                      <p className="text-[10px] text-ink-400">
                        {stat.sent} delivered · {stat.failed} failed
                      </p>
                    </div>
                    <span className="tabular text-sm font-semibold text-ink-900">{stat.count}</span>
                  </li>
                );
              })}
              {channels.size === 0 ? (
                <li className="px-5 py-6 text-center text-xs text-ink-400">No channel activity yet.</li>
              ) : null}
            </ul>
          </Card>

          <Card>
            <CardHeader title="Delivery integrations" description="Configure providers to send messages." />
            <ul className="space-y-2 p-5 text-[11px]">
              {[
                { name: "WhatsApp Business", status: "Ready for configuration", tone: "warning" as const },
                { name: "SMS gateway", status: "Not connected", tone: "neutral" as const },
                { name: "Email (SMTP)", status: "Not connected", tone: "neutral" as const },
              ].map((provider) => (
                <li key={provider.name} className="flex items-center justify-between gap-2">
                  <span className="text-ink-600">{provider.name}</span>
                  <Badge tone={provider.tone}>{provider.status}</Badge>
                </li>
              ))}
            </ul>
            <div className="border-t border-ink-100 px-5 py-3">
              <Link href="/settings" className="text-[11px] font-semibold text-brand-700">
                Open settings →
              </Link>
            </div>
          </Card>
        </div>
      </div>

      <Card className="mt-4">
        <CardHeader title="Message templates" description="Reusable copy for reminders and dispatch updates." />
        <div className="grid gap-4 p-5 sm:grid-cols-2">
          {TEMPLATES.map((template) => (
            <div key={template.name} className="rounded-lg border border-ink-200 bg-ink-50/40 p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-ink-800">{template.name}</p>
                <Badge tone={template.tone}>{template.channel}</Badge>
              </div>
              <p className="mt-2 text-[11px] leading-relaxed text-ink-500">{template.body}</p>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
