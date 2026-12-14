import Link from "next/link";
import { revalidatePath } from "next/cache";
import { requireAdministrator, requireAdministratorAction } from "@/lib/auth";
import { Container } from "@/components/ui/container";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { formatDateTime } from "@/components/shell/admin/admin-format";
import { alertContent, flushAdminTelegramAlerts, listAdminTelegramAlerts, telegramConfig } from "@/services/admin-telegram-service";

export const dynamic = "force-dynamic";

async function retryDueAlerts() {
  "use server";
  const auth = await requireAdministratorAction();
  if (!auth.ok) return;
  await flushAdminTelegramAlerts({ limit: 5, deadline: Date.now() + 15000 });
  revalidatePath("/admin/alerts");
}

export default async function AdminAlertsPage() {
  await requireAdministrator();
  const configured = telegramConfig() !== null;
  const rows = await listAdminTelegramAlerts();
  return (
    <Container className="space-y-5 py-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold">Telegram alerts</h1>
          <p className="mt-1 text-sm text-muted-foreground">Delivery history for registrations, orders, verified payments and support requests.</p>
        </div>
        <Badge variant={configured ? "primary" : "default"}>{configured ? "Credentials configured" : "Not configured"}</Badge>
      </header>
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card p-4">
        <p className="max-w-xl text-sm text-muted-foreground">
          {configured ? "New events attempt delivery immediately. Pending alerts retry when due on new events or during the daily maintenance job. Sent means Telegram accepted the message, not that your phone displayed it." : "Events are recorded even before setup. Configure TELEGRAM_BOT_TOKEN and TELEGRAM_ADMIN_CHAT_ID on the production server to enable delivery."}
        </p>
        <form action={retryDueAlerts}>
          <Button variant="outline" type="submit" disabled={!configured}>Retry due alerts</Button>
        </form>
      </section>
      <h2 className="text-base font-semibold">Latest 100 events</h2>
      <div className="divide-y divide-border rounded-lg border border-border bg-card">
        {!rows.length && <p className="p-4 text-sm text-muted-foreground">No events recorded yet.</p>}
        {rows.map((row) => {
          const content = alertContent(row);
          return (
            <article key={row.id} className="flex flex-wrap items-start justify-between gap-3 p-3 sm:p-4">
              <div className="min-w-0 space-y-1">
                <Link href={content.path} className="font-medium text-foreground hover:text-primary">{content.title}</Link>
                {row.orderNumber && <p className="text-xs text-muted-foreground">{row.orderNumber}</p>}
                <p className="text-xs text-muted-foreground">{formatDateTime(row.createdAt)} · {row.attempts} attempt{row.attempts === 1 ? "" : "s"}</p>
                {row.status === "PENDING" && row.lastError && <p className="text-xs text-muted-foreground">Last result: {row.lastError.replaceAll("_", " ")} · Retry eligible {formatDateTime(row.availableAt)}</p>}
              </div>
              <div className="flex flex-col items-end gap-1">
                <Badge variant={row.status === "SENT" ? "primary" : "default"}>{row.status === "SENT" ? "Sent" : "Pending"}</Badge>
                {row.sentAt && <p className="text-xs text-muted-foreground">{formatDateTime(row.sentAt)}</p>}
              </div>
            </article>
          );
        })}
      </div>
    </Container>
  );
}
