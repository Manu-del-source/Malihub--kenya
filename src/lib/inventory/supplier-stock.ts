/**
 * Supplier-based inventory — the pure rules shared by the listing form, cart,
 * checkout, storefront, feeds and dashboards.
 *
 * ─── The two sources ────────────────────────────────────────────────────────
 * `OWN_STOCK` (the default for every pre-existing listing) keeps the classic
 * contract: `products.quantity` is the exact remaining count and every
 * inventory guard reads it.
 *
 * `SUPPLIER_STOCK` means an external supplier holds the units. The exact
 * count is often UNKNOWN — in that case `quantity` is stored as 0 (never a
 * fabricated number, never "unlimited") and buyers see the seller-confirmed
 * `stockAvailability` instead of a remaining count. A positive `quantity` on
 * a supplier listing is a KNOWN count and is decremented with the same
 * guarded `updateMany` own-stock listings use.
 *
 * ─── Confirmation ───────────────────────────────────────────────────────────
 * Unknown-count supplier stock can only be purchased while the seller's last
 * confirmation is fresh ({@link STOCK_CONFIRMATION_MAX_AGE_HOURS}). An expired
 * (or never given) confirmation means the buyer must request one before
 * payment — this module never treats an old snapshot as live inventory.
 *
 * Everything here is pure and side-effect free so the same rules can be unit
 * tested without a database and applied identically on both sides of the
 * server boundary (server-authoritative; the browser only renders what the
 * server computed).
 */

import type { InventorySource, ListingAvailability } from "@prisma/client";

/** Supplier-stock confirmations older than this need reconfirmation. */
export const STOCK_CONFIRMATION_MAX_AGE_HOURS = 48;

const HOUR_MS = 3_600_000;

/** Buyer-facing labels — the exact wording the storefront must show. */
export const AVAILABILITY_LABELS: Record<ListingAvailability, string> = {
  IN_STOCK: "In stock",
  LIMITED_STOCK: "Limited stock",
  AVAILABLE_ON_ORDER: "Available on order",
  OUT_OF_STOCK: "Out of stock",
};

/** States a buyer may order from (subject to confirmation rules below). */
const PURCHASABLE: ReadonlySet<ListingAvailability> = new Set([
  "IN_STOCK",
  "LIMITED_STOCK",
  "AVAILABLE_ON_ORDER",
]);

export function availabilityLabel(
  availability: ListingAvailability | null | undefined
): string | null {
  return availability ? AVAILABILITY_LABELS[availability] ?? null : null;
}

export function isPurchasableAvailability(
  availability: ListingAvailability | null | undefined
): boolean {
  return availability != null && PURCHASABLE.has(availability);
}

/**
 * True when the exact remaining count is UNKNOWN: the listing is supplier
 * sourced and holds no positive count. Own-stock listings always have a
 * count (the form enforces ≥ 1), so they are never "unknown".
 */
export function isQuantityUnknown(input: {
  inventorySource: InventorySource | string;
  quantity: number;
}): boolean {
  return input.inventorySource === "SUPPLIER_STOCK" && input.quantity <= 0;
}

/** Supplier-sourced at all — gates whether availability/confirmation apply. */
export function isSupplierStock(inventorySource: InventorySource | string): boolean {
  return inventorySource === "SUPPLIER_STOCK";
}

function toDate(value: Date | string | null | undefined): Date | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isFinite(date.getTime()) ? date : null;
}

/**
 * A confirmation is fresh for 48 hours from `stockConfirmedAt`. Never fresh
 * when none was ever recorded, and never negative-aged for clock skew.
 */
export function isStockConfirmationFresh(
  confirmedAt: Date | string | null | undefined,
  now: Date = new Date()
): boolean {
  const date = toDate(confirmedAt);
  if (!date) return false;
  const ageMs = now.getTime() - date.getTime();
  return ageMs >= 0 && ageMs <= STOCK_CONFIRMATION_MAX_AGE_HOURS * HOUR_MS;
}

/**
 * True when checkout must NOT proceed until the seller reconfirms supplier
 * availability: supplier stock with an unknown count whose last confirmation
 * is missing or older than 48 hours. Known-count supplier listings and
 * own-stock listings are never gated by confirmation (their `quantity` guard
 * already prevents overselling).
 */
export function requiresStockConfirmation(input: {
  inventorySource: InventorySource | string;
  quantity: number;
  stockAvailability?: ListingAvailability | null;
  stockConfirmedAt?: Date | string | null;
  now?: Date;
}): boolean {
  if (!isSupplierStock(input.inventorySource)) return false;
  if (!isQuantityUnknown(input)) return false;
  if (!isPurchasableAvailability(input.stockAvailability)) return false;
  return !isStockConfirmationFresh(input.stockConfirmedAt, input.now);
}

/**
 * Estimated gross profit and margin for a supplier listing, in integer cents
 * and basis points. Returns null while the supplier purchase price is unknown
 * — an estimate is never fabricated from nothing.
 */
export function estimateGrossMargin(
  retailPriceCents: number,
  purchasePriceCents: number | null | undefined
): { grossProfitCents: number; marginBps: number } | null {
  if (purchasePriceCents == null || !Number.isFinite(purchasePriceCents)) return null;
  if (!Number.isFinite(retailPriceCents) || retailPriceCents <= 0) return null;
  const grossProfitCents = Math.round(retailPriceCents - purchasePriceCents);
  const marginBps = Math.round((grossProfitCents / retailPriceCents) * 10_000);
  return { grossProfitCents, marginBps };
}

/**
 * Schema.org/Google-merchant availability for structured data and the feed.
 * Supplier listings map from their confirmed `stockAvailability` — never from
 * `quantity`, which is 0 (unknown) for unknown-count supplier stock and would
 * otherwise advertise an honest listing as out of stock.
 */
export function structuredAvailability(input: {
  inventorySource: InventorySource | string;
  quantity: number;
  stockAvailability?: ListingAvailability | null;
}): "https://schema.org/InStock" | "https://schema.org/PreOrder" | "https://schema.org/OutOfStock" {
  if (isSupplierStock(input.inventorySource)) {
    switch (input.stockAvailability) {
      case "IN_STOCK":
      case "LIMITED_STOCK":
        return "https://schema.org/InStock";
      case "AVAILABLE_ON_ORDER":
        return "https://schema.org/PreOrder";
      default:
        return "https://schema.org/OutOfStock";
    }
  }
  return input.quantity > 0
    ? "https://schema.org/InStock"
    : "https://schema.org/OutOfStock";
}

/** Google Merchant Center `g:availability` values (see structuredAvailability). */
export function merchantAvailability(input: {
  inventorySource: InventorySource | string;
  quantity: number;
  stockAvailability?: ListingAvailability | null;
}): "in_stock" | "preorder" | "out_of_stock" {
  const structured = structuredAvailability(input);
  if (structured === "https://schema.org/InStock") return "in_stock";
  if (structured === "https://schema.org/PreOrder") return "preorder";
  return "out_of_stock";
}
