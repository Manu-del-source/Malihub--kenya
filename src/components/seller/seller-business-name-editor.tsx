"use client";

import { useState, useTransition } from "react";
import { Check, Pencil, X } from "lucide-react";
import { updateSellerBusinessNameAction } from "@/app/(dashboard)/seller/onboarding/actions";

export function SellerBusinessNameEditor({
  initialName,
}: {
  initialName: string;
}) {
  const [name, setName] = useState(initialName);
  const [draft, setDraft] = useState(initialName);
  const [isEditing, setIsEditing] = useState(false);
  const [error, setError] = useState("");
  const [isPending, startTransition] = useTransition();

  function saveName() {
    setError("");
    startTransition(async () => {
      const result = await updateSellerBusinessNameAction(draft);
      if (!result.success) {
        setError(result.error);
        return;
      }
      setName(result.data.businessName);
      setDraft(result.data.businessName);
      setIsEditing(false);
    });
  }

  function cancelEdit() {
    setDraft(name);
    setError("");
    setIsEditing(false);
  }

  return (
    <div className="mt-2">
      {isEditing ? (
        <div className="flex w-full max-w-xl flex-wrap items-center gap-2">
          <label htmlFor="seller-business-name" className="sr-only">
            Shop name
          </label>
          <input
            id="seller-business-name"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            maxLength={100}
            autoFocus
            disabled={isPending}
            className="min-h-11 min-w-0 flex-1 rounded-xl border border-border bg-card px-3 text-base text-foreground outline-none focus:border-primary"
          />
          <button
            type="button"
            onClick={saveName}
            disabled={isPending || draft.trim().length < 2 || draft.trim() === name}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Check className="h-4 w-4" aria-hidden />
            {isPending ? "Saving…" : "Save"}
          </button>
          <button
            type="button"
            onClick={cancelEdit}
            disabled={isPending}
            aria-label="Cancel shop name edit"
            className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-border text-muted-foreground hover:bg-muted disabled:opacity-50"
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
          {error && (
            <p role="alert" className="w-full text-sm text-red-400">
              {error}
            </p>
          )}
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="font-display text-3xl font-medium">{name}</h1>
          <button
            type="button"
            onClick={() => {
              setDraft(name);
              setError("");
              setIsEditing(true);
            }}
            aria-label="Edit shop name"
            title="Edit shop name"
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-border text-muted-foreground transition hover:border-primary/50 hover:text-primary"
          >
            <Pencil className="h-4 w-4" aria-hidden />
          </button>
        </div>
      )}
    </div>
  );
}
