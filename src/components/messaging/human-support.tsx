"use client";
import { useCallback, useEffect, useState, type FormEvent } from "react";

type Ticket = { id: string; status: string; messages: { id: string; authorId: string; content: string }[] };

export function HumanSupport({ ticketId }: { ticketId?: string }) {
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [viewer, setViewer] = useState("");
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [loaded, setLoaded] = useState(false);
  const refresh = useCallback(async () => {
    try {
      const response = await fetch("/api/malibot/support" + (ticketId ? "?ticket=" + encodeURIComponent(ticketId) : ""), { cache: "no-store" });
      if (!response.ok) throw new Error("Unable to load support. Try again.");
      const data = await response.json() as { ticket: Ticket | null; viewerId: string };
      setTicket(data.ticket); setViewer(data.viewerId); setLoaded(true);
    } catch { setError("Unable to load support. Trying again…"); }
  }, [ticketId]);
  useEffect(() => {
    void refresh();
    const interval = window.setInterval(() => { if (!document.hidden) void refresh(); }, 10000);
    return () => window.clearInterval(interval);
  }, [refresh]);
  async function send(event: FormEvent) {
    event.preventDefault();
    if (busy || !input.trim()) return;
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/malibot/support", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ticketId: ticketId ?? ticket?.id, content: input }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Unable to send.");
      setInput(""); await refresh();
    } catch (err) { setError(err instanceof Error ? err.message : "Unable to send."); }
    finally { setBusy(false); }
  }
  return <section className="space-y-4 p-4">
    <h2 className="text-lg font-semibold">Human support</h2>
    <p className="text-sm text-muted-foreground">{ticket ? (ticket.status === "OPEN" ? "Waiting for support" : "Support conversation") : "Describe your issue to notify our team. Replies appear here."}</p>
    <p className="text-xs text-muted-foreground">Never share passwords, PINs, OTPs or card details. Messages are saved for the support team.</p>
    <div className="max-h-96 space-y-2 overflow-y-auto" aria-live="polite">
      {ticket?.messages.map(message => <div key={message.id} className={message.authorId === viewer ? "ml-auto max-w-[85%] rounded-xl bg-primary p-3 text-primary-foreground" : "mr-auto max-w-[85%] rounded-xl bg-muted p-3"}>
        <p className="text-xs font-semibold">{message.authorId === viewer ? "You" : ticketId ? "Customer" : "MaliHub Support"}</p><p className="whitespace-pre-wrap break-words text-sm">{message.content}</p>
      </div>)}
    </div>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <form onSubmit={send} className="flex gap-2"><input aria-label="Support message" className="min-w-0 flex-1 rounded-xl border border-border bg-background p-3" value={input} onChange={e => setInput(e.target.value)} maxLength={2000} placeholder="Write a message…" /><button className="rounded-xl bg-primary px-4 text-primary-foreground disabled:opacity-50" disabled={!loaded || busy || !input.trim() || (!!ticketId && (!ticket || !["OPEN","IN_PROGRESS"].includes(ticket.status)))}>Send</button></form>
  </section>;
}
