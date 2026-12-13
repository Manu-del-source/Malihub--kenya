import Link from "next/link";
import { requireAdministrator } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { HumanSupport } from "@/components/messaging/human-support";

export default async function SupportPage({ searchParams }: { searchParams: Promise<{ ticket?: string }> }) {
  await requireAdministrator();
  const { ticket } = await searchParams;
  const tickets = await prisma.supportTicket.findMany({ where: { subject: "MaliBot human support" }, orderBy: { updatedAt: "desc" }, take: 100, select: { id: true, status: true, user: { select: { email: true } } } });
  const selected = tickets.find(t => t.id === ticket);
  return <div className="mx-auto max-w-5xl space-y-4 p-4"><h1 className="text-2xl font-bold">Customer support</h1><div className="grid gap-4 md:grid-cols-[1fr_2fr]"><div className="space-y-2">{tickets.length === 0 && <p>No support requests yet.</p>}{tickets.map(t => <Link key={t.id} href={"/admin/support?ticket=" + t.id} className="block break-all rounded-xl border border-border p-3"><p>{t.user.email}</p><p className="text-xs text-muted-foreground">{t.status}</p></Link>)}</div><div className="rounded-xl border border-border">{selected ? <HumanSupport key={selected.id} ticketId={selected.id} /> : <p className="p-4 text-muted-foreground">Select a conversation to reply.</p>}</div></div></div>;
}
