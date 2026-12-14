import "server-only";
import { prisma } from "@/lib/prisma";

type AlertKind = "REGISTRATION" | "ORDER_PLACED" | "PAYMENT_VERIFIED" | "SUPPORT_REQUESTED";
type AlertRow = {
  id: string;
  kind: AlertKind;
  targetId: string;
  orderNumber: string | null;
  amountCents: number | null;
  currency: string | null;
  attempts: number;
};
type TelegramConfig = { token: string; chatId: string };

export function telegramConfig(env: Record<string, string | undefined> = process.env): TelegramConfig | null {
  const token = env.TELEGRAM_BOT_TOKEN?.trim();
  const chatId = env.TELEGRAM_ADMIN_CHAT_ID?.trim();
  // Only an explicitly configured private user chat, never a customer-supplied
  // recipient, group, username, channel or arbitrary endpoint.
  if (!token || !/^\d{5,20}:[A-Za-z0-9_-]{20,100}$/.test(token) ||
      !chatId || !/^[1-9]\d{0,19}$/.test(chatId)) return null;
  return { token, chatId };
}

const ALERT_ORIGIN = "https://www.malihubke.online";

export function alertContent(row: Pick<AlertRow, "kind" | "targetId" | "orderNumber" | "amountCents" | "currency">): { title: string; text: string; path: string } {
  const amount = row.currency && row.amountCents !== null
    ? `${row.currency} ${(row.amountCents / 100).toLocaleString("en-KE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : "Not recorded";
  const order = row.orderNumber ?? "";
  switch (row.kind) {
    case "REGISTRATION":
      return { title: "New MaliHub registration", text: "👤 New MaliHub registration\nA new account has joined MaliHub.", path: "/admin/users/" + row.targetId };
    case "ORDER_PLACED":
      return { title: "New order placed", text: `🛒 New order placed\nOrder: ${order}\nTotal: ${amount}\nAwaiting payment at order creation.`, path: "/admin/orders/" + row.targetId };
    case "PAYMENT_VERIFIED":
      return { title: "Payment verified", text: `💰 Paystack payment verified\nOrder: ${order}\nAmount: ${amount}\nCheck the order before fulfilment.`, path: "/admin/orders/" + row.targetId };
    case "SUPPORT_REQUESTED":
      return { title: "Human support requested", text: "💬 Human support requested\nA customer needs assistance.", path: "/admin/support?ticket=" + row.targetId };
  }
}

type DeliveryResult = { ok: true } | { ok: false; code: string; retryAfterSeconds: number };

/** Telegram's API includes the token in the request path. Never log the
 * request URL, provider response, fetch exception or the config object. */
export async function deliverTelegramAlert(config: TelegramConfig, text: string, path: string, request: typeof fetch = fetch): Promise<DeliveryResult> {
  try {
    const response = await request(`https://api.telegram.org/bot${config.token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: config.chatId,
        text: text + "\n\n" + ALERT_ORIGIN + path,
        link_preview_options: { is_disabled: true },
        protect_content: true,
      }),
      signal: AbortSignal.timeout(2500),
      redirect: "error",
      cache: "no-store",
    });
    const result = await response.json().catch(() => null) as { ok?: boolean; parameters?: { retry_after?: number } } | null;
    if (response.ok && result?.ok === true) return { ok: true };
    const retry = result?.parameters?.retry_after;
    return { ok: false, code: response.status === 429 ? "rate_limited" : response.status === 401 || response.status === 403 ? "configuration_or_access" : "telegram_rejected", retryAfterSeconds: typeof retry === "number" && Number.isFinite(retry) ? Math.max(0, Math.min(86400, retry)) : 0 };
  } catch {
    return { ok: false, code: "network_or_timeout", retryAfterSeconds: 0 };
  }
}

/**
 * Claim one row atomically (including against another server instance). The
 * two-minute lease expires if the process crashes. A successful provider
 * response followed by a DB outage can still cause a duplicate on retry —
 * Telegram has no sendMessage idempotency key. The underlying event is unique.
 */
async function claimAlert(): Promise<AlertRow | undefined> {
  const rows = await prisma.$queryRaw<AlertRow[]>`
    WITH due AS (
      SELECT id FROM public.admin_telegram_alerts
      WHERE status = 'PENDING' AND available_at <= now()
      ORDER BY available_at, created_at, id
      LIMIT 1 FOR UPDATE SKIP LOCKED
    )
    UPDATE public.admin_telegram_alerts AS a
    SET attempts = a.attempts + 1, available_at = now() + interval '2 minutes'
    FROM due WHERE a.id = due.id
    RETURNING a.id, a.kind, a.target_id AS "targetId",
      a.order_number AS "orderNumber", a.amount_cents AS "amountCents", a.currency, a.attempts
  `;
  return rows[0];
}

export function retryDelaySeconds(attempts: number, providerDelay: number): number {
  return Math.max(providerDelay, Math.min(3600, 60 * 2 ** Math.min(6, Math.max(0, attempts - 1))));
}

/** Best effort, bounded post-commit dispatch. Missing configuration means
 * events stay queued. No error may turn a successful order/signup into failure. */
export async function flushAdminTelegramAlerts(options: { limit?: number; deadline?: number } = {}): Promise<{ sent: number; failed: number }> {
  const config = telegramConfig();
  const outcome = { sent: 0, failed: 0 };
  if (!config) return outcome;
  const limit = Math.max(0, Math.min(20, options.limit ?? 1));
  const deadline = options.deadline ?? Date.now() + 4000;
  try {
    for (let i = 0; i < limit && Date.now() + 2800 < deadline; i++) {
      const row = await claimAlert();
      if (!row) break;
      const content = alertContent(row);
      const delivery = await deliverTelegramAlert(config, content.text, content.path);
      if (delivery.ok) {
        await prisma.$executeRaw`UPDATE public.admin_telegram_alerts
          SET status = 'SENT', sent_at = now(), last_error = NULL
          WHERE id = ${row.id} AND attempts = ${row.attempts} AND status = 'PENDING'`;
        outcome.sent++;
      } else {
        const seconds = retryDelaySeconds(row.attempts, delivery.retryAfterSeconds);
        await prisma.$executeRaw`UPDATE public.admin_telegram_alerts
          SET last_error = ${delivery.code}, available_at = now() + (${seconds} * interval '1 second')
          WHERE id = ${row.id} AND attempts = ${row.attempts} AND status = 'PENDING'`;
        outcome.failed++;
        // Avoid repeatedly hitting an inaccessible bot or a rate-limited chat.
        break;
      }
    }
  } catch {
    // Never attach a raw exception because network URLs contain the bot token.
    console.warn("[admin-telegram] Outbox dispatch could not complete");
  }
  return outcome;
}

export type AlertHistoryRow = AlertRow & {
  status: "PENDING" | "SENT";
  lastError: string | null;
  createdAt: Date;
  sentAt: Date | null;
  availableAt: Date;
};

export async function listAdminTelegramAlerts(): Promise<AlertHistoryRow[]> {
  return prisma.$queryRaw<AlertHistoryRow[]>`
    SELECT id, kind, target_id AS "targetId", order_number AS "orderNumber", amount_cents AS "amountCents",
      currency, status, attempts, last_error AS "lastError", created_at AS "createdAt",
      sent_at AS "sentAt", available_at AS "availableAt"
    FROM public.admin_telegram_alerts ORDER BY created_at DESC, id DESC LIMIT 100
  `;
}
