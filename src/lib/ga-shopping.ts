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

type Purchase = NonNullable<import("@/lib/payments/payment-snapshot").BuyerPaymentSnapshot["purchase"]>;
const sentPurchases = new Set<string>();

/** Local duplicate suppression plus GA4's stable transaction_id. */
export function trackVerifiedPurchase(purchase: Purchase): boolean {
  if (typeof window === "undefined" || readConsent() !== "all" || !purchase.items.length) return false;
  const gtag = (window as unknown as { gtag?: (...args: unknown[]) => void }).gtag;
  if (typeof gtag !== "function") return false;
  const key = "mh_ga_purchase_" + purchase.transactionId;
  if (sentPurchases.has(key)) return true;
  try { if (window.localStorage.getItem(key)) return true; } catch { /* storage unavailable */ }
  try {
    gtag("event", "purchase", {
      transaction_id: purchase.transactionId,
      currency: "KES",
      value: purchase.items.reduce((sum, item) => sum + item.price * item.quantity, 0),
      shipping: purchase.shipping,
      items: purchase.items,
    });
    sentPurchases.add(key);
    try { window.localStorage.setItem(key, "1"); } catch { /* GA also deduplicates by transaction_id */ }
    return true;
  } catch { return false; }
}

/** Count newly provisioned email accounts only, not login or duplicate submissions. */
export function trackEmailRegistration(): void {
  if (typeof window === "undefined" || readConsent() !== "all") return;
  const gtag = (window as unknown as { gtag?: (...args: unknown[]) => void }).gtag;
  if (typeof gtag !== "function") return;
  try {
    gtag("event", "sign_up", {
      method: "email",
      page_location: window.location.origin + window.location.pathname,
      page_referrer: "",
    });
  } catch { /* Registration must not depend on analytics. */ }
}
