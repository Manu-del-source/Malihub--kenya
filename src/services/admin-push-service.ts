import "server-only";
import { flushAdminTelegramAlerts } from "@/services/admin-telegram-service";
import { sendNotification } from "web-push";
import { prisma } from "@/lib/prisma";
import { logServerError } from "@/lib/safe-log";
import { validPushEndpoint } from "@/lib/notifications/push-endpoint";

export async function sendRegistrationPush(): Promise<void> {
  await Promise.all([sendAdminPush({ title: "New MaliHub registration", body: "A new user has joined MaliHub. Open the app to view their account.", url: "/admin/users" }), flushAdminTelegramAlerts()]);
}

export async function sendSupportPush(ticketId: string): Promise<void> {
  await Promise.all([sendAdminPush({ title: "Human support requested", body: "A customer needs your help. Open MaliHub to reply.", url: "/admin/support?ticket=" + ticketId }), flushAdminTelegramAlerts()]);
}

async function sendAdminPush(payload: { title: string; body: string; url: string }): Promise<void> {
  const publicKey = process.env.WEB_PUSH_PUBLIC_KEY;
  const privateKey = process.env.WEB_PUSH_PRIVATE_KEY;
  const subject = process.env.WEB_PUSH_SUBJECT;
  if (!publicKey || !privateKey || !subject) return;
  try {
    const subscriptions = await prisma.adminPushSubscription.findMany({
      where: { user: { role: { in: ["ADMIN", "SUPER_ADMIN"] }, isActive: true, isBanned: false } },
    });
    await Promise.allSettled(subscriptions.map(async (subscription) => {
      if (!validPushEndpoint(subscription.endpoint)) return;
      try {
        await sendNotification(
          { endpoint: subscription.endpoint, keys: { p256dh: subscription.p256dh, auth: subscription.auth } },
          JSON.stringify(payload),
          { vapidDetails: { subject, publicKey, privateKey }, TTL: 3600, timeout: 5000 },
        );
      } catch (error) {
        const status = (error as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) {
          await prisma.adminPushSubscription.deleteMany({ where: { endpoint: subscription.endpoint, userId: subscription.userId } });
        } else {
          // Do not log endpoint URLs or subscription secrets.
          console.warn("[admin-push] Delivery failed", status ?? "unknown");
        }
      }
    }));
  } catch (error) {
    logServerError("[admin-push] Admin notification delivery failed", error);
  }
}
