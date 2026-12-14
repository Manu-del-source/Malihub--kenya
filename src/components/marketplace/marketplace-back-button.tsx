"use client";

import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";

export function MarketplaceBackButton() {
  const router = useRouter();

  return (
    <button
      type="button"
      onClick={() => {
        if (window.history.length > 1) router.back();
        else router.push("/");
      }}
      className="mb-1 inline-flex h-9 items-center gap-1.5 rounded-md text-xs font-medium text-foreground transition hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
      aria-label="Go back to the previous page"
    >
      <ArrowLeft className="h-4 w-4" aria-hidden="true" />
      Back
    </button>
  );
}
