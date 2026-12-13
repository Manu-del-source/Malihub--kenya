"use client";

import { readConsent } from "@/lib/cookie-consent";

type Item = { item_id: string; price?: number; quantity: number };
type EcommerceEvent = "view_item" | "add_to_cart" | "begin_checkout";

/** Analytics must never block shopping or bypass the visitor's consent. */
export function trackShoppingEvent(name: EcommerceEvent, items: Item[]): boolean {
  if (typeof window === "undefined" || readConsent() !== "all" || !items.length) return false;
  const gtag = (window as unknown as { gtag?: (...args: unknown[]) => void }).gtag;
  if (typeof gtag !== "function") return false;
  try {
    const value = items.every((item) => item.price !== undefined)
      ? items.reduce((sum, item) => sum + (item.price ?? 0) * item.quantity, 0)
      : undefined;
    gtag("event", name, { currency: "KES", ...(value !== undefined ? { value } : {}), items });
    return true;
  } catch {
    return false;
  }
}
