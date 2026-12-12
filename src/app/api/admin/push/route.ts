import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser, isAdministratorRole } from "@/lib/auth";
import { verifySameOrigin } from "@/lib/csrf";
import { prisma } from "@/lib/prisma";
import { validPushEndpoint } from "@/lib/notifications/push-endpoint";

const schema = z.object({
  endpoint: z.string().max(2048).refine(validPushEndpoint),
  keys: z.object({
    p256dh: z.string().regex(/^[A-Za-z0-9_-]{87}$/),
    auth: z.string().regex(/^[A-Za-z0-9_-]{22}$/),
  }),
});
async function administrator() {
  const user = (await getCurrentUser())?.user;
  return user && user.isActive && !user.isBanned && isAdministratorRole(user.role) ? user : null;
}
export async function GET() {
  if (!await administrator()) return NextResponse.json({}, { status: 403 });
  const publicKey = process.env.WEB_PUSH_PUBLIC_KEY;
  return NextResponse.json({ publicKey: publicKey && process.env.WEB_PUSH_PRIVATE_KEY && process.env.WEB_PUSH_SUBJECT ? publicKey : null }, { headers: { "Cache-Control": "no-store" } });
}
export async function POST(request: NextRequest) {
  const csrf = verifySameOrigin(request);
  if (csrf) return csrf;
  const user = await administrator();
  if (!user) return NextResponse.json({}, { status: 403 });
  if (!process.env.WEB_PUSH_PUBLIC_KEY || !process.env.WEB_PUSH_PRIVATE_KEY || !process.env.WEB_PUSH_SUBJECT) return NextResponse.json({}, { status: 503 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({}, { status: 400 });
  const { endpoint, keys } = parsed.data;
  await prisma.adminPushSubscription.upsert({
    where: { endpoint },
    create: { endpoint, userId: user.id, ...keys },
    update: { userId: user.id, ...keys },
  });
  return NextResponse.json({ success: true });
}
export async function DELETE(request: NextRequest) {
  const csrf = verifySameOrigin(request);
  if (csrf) return csrf;
  const user = await administrator();
  if (!user) return NextResponse.json({}, { status: 403 });
  const parsed = z.object({ endpoint: z.string().max(2048) }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({}, { status: 400 });
  await prisma.adminPushSubscription.deleteMany({ where: { endpoint: parsed.data.endpoint, userId: user.id } });
  return NextResponse.json({ success: true });
}
