import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { flushAdminTelegramAlerts } from "@/services/admin-telegram-service";
import { prisma } from "@/lib/prisma";
import { verifyPaystackPaymentStatus } from "@/services/payment-verify-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const actual = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(secret ? `Bearer ${secret}` : "");
  if (!secret || actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const deadline = Date.now() + 45_000;
  const pending = await prisma.payment.findMany({
    where: {
      provider: "PAYSTACK",
      OR: [
        { status: { in: ["PENDING", "PROCESSING"] }, createdAt: { lt: new Date(Date.now() - 5 * 60_000) } },
        { status: "SUCCESS", order: { status: "PENDING" } },
      ],
    },
    select: { id: true },
    orderBy: [{ updatedAt: "asc" }, { id: "asc" }],
    take: 30,
  });
  let checked = 0;
  let errors = 0;
  // Provider verification independently checks reference, amount and currency
  // and uses the existing transaction-safe settlement claims.
  for (const payment of pending) {
    if (Date.now() >= deadline) break;
    try { await verifyPaystackPaymentStatus(prisma, { paymentId: payment.id }); }
    catch { errors++; }
    checked++;
  }
  // Retention is opt-in; do not remove historical analytics before an operator
  // has selected a policy. Delete at most 1,000 expired records per invocation.
  const retentionDays = Number(process.env.MALIHUB_ANALYTICS_RETENTION_DAYS);
  let expiredAnalytics = 0;
  if (Number.isInteger(retentionDays) && retentionDays >= 30 && retentionDays <= 365 && Date.now() < deadline) {
    const cutoff = new Date(Date.now() - retentionDays * 86_400_000);
    const expired = await prisma.siteAnalyticsEvent.findMany({ where: { createdAt: { lt: cutoff } }, select: { id: true }, take: 1000, orderBy: { createdAt: "asc" } });
    if (expired.length) {
      expiredAnalytics = (await prisma.siteAnalyticsEvent.deleteMany({ where: { id: { in: expired.map(event => event.id) }, createdAt: { lt: cutoff } } })).count;
    }
  }
  const telegram = await flushAdminTelegramAlerts({ limit: 10, deadline: Math.min(deadline, Date.now() + 15_000) });
  return NextResponse.json({ checked, errors, remaining: pending.length - checked, expiredAnalytics, telegram });
}
