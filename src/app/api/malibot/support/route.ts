import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCurrentUser, isAdministratorRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { verifySameOrigin } from "@/lib/csrf";
import { rateLimit } from "@/lib/rate-limit";
import { sendSupportPush } from "@/services/admin-push-service";

export const dynamic = "force-dynamic";
const subject = "MaliBot human support";
const schema = z.object({ ticketId: z.string().uuid().optional(), content: z.string().trim().min(1).max(2000) });
const selection = { id: true, status: true, messages: { orderBy: { createdAt: "asc" as const }, select: { id: true, authorId: true, content: true, createdAt: true } } };
const active = { in: ["OPEN", "IN_PROGRESS"] as ("OPEN" | "IN_PROGRESS")[] };
const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

export async function GET(request: NextRequest) {
  const user = (await getCurrentUser())?.user;
  if (!user) return fail("Sign in first.", 401);
  const id = request.nextUrl.searchParams.get("ticket");
  if (id && !z.string().uuid().safeParse(id).success) return fail("Invalid ticket.", 400);
  const admin = isAdministratorRole(user.role);
  const ticket = await prisma.supportTicket.findFirst({
    where: { subject, ...(id ? { id } : { status: active }), ...(!admin || !id ? { userId: user.id } : {}) },
    orderBy: { createdAt: "desc" }, select: selection,
  });
  return NextResponse.json({ ticket, viewerId: user.id });
}

export async function POST(request: NextRequest) {
  const csrf = verifySameOrigin(request);
  if (csrf) return csrf;
  const user = (await getCurrentUser())?.user;
  if (!user) return fail("Sign in first.", 401);
  if (!(await rateLimit.malibot(user.id)).success) return fail("Please wait before sending another message.", 429);
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail("Enter a valid message.", 400);
  const { ticketId, content } = parsed.data;
  const admin = isAdministratorRole(user.role);
  const result = await prisma.$transaction(async (tx) => {
    // Serialize requests for the same customer to avoid duplicate open tickets.
    await tx.$queryRaw`SELECT id FROM users WHERE id = ${user.id}::uuid FOR UPDATE`;
    const existing = await tx.supportTicket.findFirst({ where: { subject, status: active, ...(ticketId ? { id: ticketId } : { userId: user.id }), ...(!admin ? { userId: user.id } : {}) } });
    if (ticketId && !existing) return null;
    const ticket = existing ?? await tx.supportTicket.create({ data: { userId: user.id, subject } });
    const replying = admin && ticket.userId !== user.id;
    await tx.ticketMessage.create({ data: { ticketId: ticket.id, authorId: user.id, content } });
    await tx.supportTicket.update({ where: { id: ticket.id }, data: { status: replying ? "IN_PROGRESS" : "OPEN" } });
    if (replying) {
      await tx.notification.create({ data: { userId: ticket.userId, type: "NEW_MESSAGE", title: "MaliHub support replied", body: "Open your support conversation to read the reply.", linkUrl: "/messages/assistant?human=1" } });
    } else {
      const recipients = await tx.user.findMany({ where: { role: { in: ["ADMIN", "SUPER_ADMIN"] }, isActive: true, isBanned: false, id: { not: user.id } }, select: { id: true } });
      await tx.notification.createMany({ data: recipients.map(({ id }) => ({ userId: id, type: "NEW_MESSAGE", title: "Human support requested", body: "A customer needs assistance.", linkUrl: "/admin/support?ticket=" + ticket.id })) });
    }
    return { id: ticket.id, replying };
  });
  if (!result) return fail("Conversation not available.", 404);
  if (!result.replying) await sendSupportPush(result.id);
  return NextResponse.json({ ticketId: result.id });
}
