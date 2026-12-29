"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

const options = [
  { value: "none", label: "Normal mode", detail: "Use MaliHub's standard copper and dark theme." },
  { value: "christmas", label: "Christmas", detail: "Festive red and gold accents with a Christmas message." },
  { value: "new-year", label: "New Year", detail: "Midnight blue banner with fireworks and a gold Happy New Year greeting." },
  { value: "eid", label: "Eid", detail: "Emerald and gold accents with an Eid greeting." },
  { value: "black-friday", label: "Black Friday", detail: "High-contrast monochrome promotional styling." },
] as const;

function toLocalInput(value: string | null) {
  if (!value) return "";
  const date = new Date(value);
  const offset = date.getTimezoneOffset();
  return new Date(date.getTime() - offset * 60_000).toISOString().slice(0, 16);
}

export function SeasonalModeControl({
  initialSeason,
  initialMessage,
  initialStartsAt,
  initialEndsAt,
}: {
  initialSeason: string;
  initialMessage: string;
  initialStartsAt: string | null;
  initialEndsAt: string | null;
}) {
  const [season, setSeason] = useState(initialSeason);
  const [message, setMessage] = useState(initialMessage);
  const [startsAt, setStartsAt] = useState(toLocalInput(initialStartsAt));
  const [endsAt, setEndsAt] = useState(toLocalInput(initialEndsAt));
  const [saving, setSaving] = useState(false);

  async function save() {
    setSaving(true);
    try {
      const response = await fetch("/api/site-experience", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          season,
          message,
          startsAt: startsAt ? new Date(startsAt).toISOString() : null,
          endsAt: endsAt ? new Date(endsAt).toISOString() : null,
        }),
      });
      const data = await response.json() as { error?: string };
      if (!response.ok) throw new Error(data.error || "Could not save seasonal mode");
      toast.success(season === "none" ? "Normal MaliHub theme restored" : startsAt || endsAt ? "Seasonal mode schedule saved" : "Seasonal mode activated");
      window.dispatchEvent(new Event("seasonal-mode-updated"));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save seasonal mode");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="glass max-w-3xl rounded-2xl p-5 sm:p-7">
      <label htmlFor="season" className="text-sm font-semibold">Choose storefront mode</label>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            onClick={() => setSeason(option.value)}
            aria-pressed={season === option.value}
            className={`rounded-xl border p-4 text-left transition ${season === option.value ? "border-primary bg-primary/10" : "border-border hover:border-primary/50"}`}
          >
            <span className="block text-sm font-semibold">{option.label}</span>
            <span className="mt-1 block text-xs leading-5 text-muted-foreground">{option.detail}</span>
          </button>
        ))}
      </div>
      <label htmlFor="season-message" className="mt-6 block text-sm font-semibold">Optional storefront message</label>
      <input
        id="season-message"
        value={message}
        onChange={(event) => setMessage(event.target.value.slice(0, 120))}
        maxLength={120}
        placeholder="Use the default greeting"
        className="mt-2 h-11 w-full rounded-xl border border-border bg-background px-3 text-sm outline-none focus:border-primary"
      />
      <p className="mt-1 text-xs text-muted-foreground">Leave blank to use MaliHub&apos;s default message for the selected occasion.</p>

      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="season-start" className="block text-sm font-semibold">Start date and time (optional)</label>
          <input id="season-start" type="datetime-local" value={startsAt} onChange={(event) => setStartsAt(event.target.value)} className="mt-2 h-11 w-full rounded-xl border border-border bg-background px-3 text-sm" />
        </div>
        <div>
          <label htmlFor="season-end" className="block text-sm font-semibold">End date and time (optional)</label>
          <input id="season-end" type="datetime-local" value={endsAt} onChange={(event) => setEndsAt(event.target.value)} className="mt-2 h-11 w-full rounded-xl border border-border bg-background px-3 text-sm" />
        </div>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">Dates use your browser&apos;s local time. Leave both blank to activate immediately with no automatic end date. Set an end date to return to Normal mode automatically.</p>
      <div className="mt-6 flex flex-wrap items-center gap-3">
        <Button type="button" onClick={() => void save()} disabled={saving}>
          {saving ? "Saving…" : season === "none" ? "Restore normal mode" : startsAt || endsAt ? "Save seasonal schedule" : "Activate seasonal mode"}
        </Button>
        <span className="text-xs text-muted-foreground">Applies to all visitors after saving.</span>
      </div>
    </section>
  );
}
