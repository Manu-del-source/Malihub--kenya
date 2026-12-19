"use client";

import { useActionState } from "react";
import { feedbackOptions } from "@/lib/seller-feedback";
import { rateSeller } from "./review";

export function RatingForm({ orderId }: { orderId: string }) {
  const [message, action, pending] = useActionState(rateSeller, "");
  if (message === "saved") return <p role="status">Thank you for reviewing this seller.</p>;
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="orderId" value={orderId} />
      <fieldset>
        <legend className="font-semibold">Rate this seller</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {[1, 2, 3, 4, 5].map(stars => (
            <label key={stars} className="cursor-pointer">
              <input className="peer sr-only" type="radio" name="rating" value={stars} required aria-label={stars + " out of 5"} />
              <span className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-border peer-checked:bg-primary peer-checked:text-primary-foreground peer-focus-visible:ring-2">{stars} ★</span>
            </label>
          ))}
        </div>
      </fieldset>
      <select className="w-full rounded-lg border border-border bg-background p-3" name="comment" aria-label="Optional feedback">
        <option value="">Add feedback (optional)</option>
        {feedbackOptions.map(option => <option key={option}>{option}</option>)}
      </select>
      <p className="text-xs text-muted-foreground">Your rating and feedback will be public without your name. You can review this order once.</p>
      <button disabled={pending} className="rounded-full bg-primary px-5 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-60">{pending ? "Saving…" : "Submit review"}</button>
      {message && <p role="alert">{message}</p>}
    </form>
  );
}
