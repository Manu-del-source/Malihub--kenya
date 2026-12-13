"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowLeft, Bot, Send } from "lucide-react";
import { HumanSupport } from "@/components/messaging/human-support";

type Message = { id: string; role: "user" | "assistant"; content: string; sources?: string[] };

const LEGACY_STORAGE_KEY = "malihub:malibot:conversation:v1";
const SUGGESTIONS = [
  "How do I track my order?",
  "I have a payment problem",
  "How do I sell on MaliHub?",
  "How do I reset my password?",
];

const GREETING: Message = {
  id: "greeting",
  role: "assistant",
  content: "Hello! I'm MaliBot, MaliHub's support assistant. Ask me about orders, payments, delivery, selling, listings or your account. I’ll guide you to the right place.",
};

export function MaliBot({ initialHuman = false }: { initialHuman?: boolean }) {
  const [human, setHuman] = useState(initialHuman);
  const [messages, setMessages] = useState<Message[]>([GREETING]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try { sessionStorage.removeItem(LEGACY_STORAGE_KEY); } catch { /* storage unavailable */ }
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  async function sendMessage(value: string) {
    const content = value.trim();
    if (!content || busy) return;

    if (/\b(human support|human agent|real person|speak to (a |an )?(human|person|agent)|talk to (a |an )?(human|person|agent))\b/i.test(content)) {
      setHuman(true);
      return;
    }

    const userMessage: Message = { id: crypto.randomUUID(), role: "user", content };
    const next = [...messages, userMessage];
    setMessages(next);
    setInput("");
    setBusy(true);
    setError("");

    try {
      const response = await fetch("/api/malibot/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          messages: [{ role: "user", content }],
        }),
      });
      const payload = await response.json() as { success?: boolean; reply?: string; error?: string; sources?: string[] };
      if (!response.ok || !payload.success || !payload.reply) {
        throw new Error(payload.error || "MaliBot could not respond. Please try again.");
      }
      setMessages((current) => [
        ...current,
        { id: crypto.randomUUID(), role: "assistant", content: payload.reply!, sources: payload.sources },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Connection problem. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void sendMessage(input);
  }

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <header className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border px-3 py-3">
        <Link href="/messages" aria-label="Back" className="rounded-full p-1.5 hover:bg-muted lg:hidden">
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-pink-400 to-rose-500 text-white">
          <Bot className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">MaliBot AI Support</p>
          <p className="text-xs text-muted-foreground">MaliHub Kenya · {busy ? "Replying…" : "MaliHub support"}</p>
        </div>
        <button type="button" onClick={() => setHuman(!human)}
          className="text-xs font-medium text-primary-300 hover:underline"
        >
          {human ? "Back to MaliBot" : "Human support"}
        </button>
      </header>

      {human ? <HumanSupport /> : <>
      <p className="px-4 py-2 text-xs text-muted-foreground">General questions may be processed by Google Gemini. Order lookups stay on MaliHub. Never enter passwords, PINs, payment details or private contact information.</p>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4" aria-live="polite">
        {messages.map((message) => (
          <div key={message.id} className={message.role === "user" ? "flex justify-end" : "flex justify-start"}>
            <div className={`min-w-0 max-w-[88%] break-words [overflow-wrap:anywhere] whitespace-pre-wrap rounded-2xl px-3.5 py-2.5 text-sm leading-5 ${
              message.role === "user" ? "bg-primary text-primary-foreground" : "bg-muted text-foreground"
            }`}>
              {message.content}
              {message.role === "assistant" && message.sources && message.sources.length > 0 && (
                <p className="mt-2 border-t border-border/60 pt-1.5 text-[10px] text-muted-foreground">
                  MaliHub guides: {message.sources.join(" · ")}
                </p>
              )}
            </div>
          </div>
        ))}
        {busy && (
          <div className="flex justify-start">
            <div className="rounded-2xl bg-muted px-3.5 py-2.5 text-sm text-muted-foreground">MaliBot is thinking…</div>
          </div>
        )}
        {error && (
          <div className="mx-auto max-w-md rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-center text-xs text-destructive">
            {error}
          </div>
        )}
        <div ref={endRef} />
      </div>

      <div className="shrink-0 border-t border-border px-3 pt-2">
        <div className="flex gap-2 overflow-x-auto pb-2 [scrollbar-width:none]">
          {SUGGESTIONS.map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              disabled={busy}
              onClick={() => void sendMessage(suggestion)}
              className="shrink-0 rounded-full border border-border bg-card px-3 py-1.5 text-xs hover:border-primary/50 disabled:opacity-50"
            >
              {suggestion}
            </button>
          ))}
        </div>
        <form onSubmit={submit} className="flex items-center gap-2 pb-3">
          <input
            value={input}
            onChange={(event) => setInput(event.target.value)}
            maxLength={2000}
            disabled={busy}
            placeholder="Ask MaliBot a question…"
            aria-label="Message MaliBot"
            className="h-11 min-w-0 flex-1 rounded-full border border-border bg-background/60 px-4 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
          />
          <button
            type="submit"
            aria-label="Send message"
            disabled={busy || !input.trim()}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground disabled:opacity-50"
          >
            <Send className="h-4 w-4" />
          </button>
        </form>
        <p className="pb-2 text-center text-[10px] text-muted-foreground">
          Don’t share passwords, M-Pesa PINs, OTPs or card details. MaliBot can check your own order and shipment status when you provide the order number. It cannot change orders or approve refunds.
        </p>
      </div>
      </>}
    </div>
  );
}
