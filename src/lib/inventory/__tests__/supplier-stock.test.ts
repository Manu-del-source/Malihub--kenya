import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  AVAILABILITY_LABELS,
  STOCK_CONFIRMATION_MAX_AGE_HOURS,
  availabilityLabel,
  estimateGrossMargin,
  isPurchasableAvailability,
  isQuantityUnknown,
  isStockConfirmationFresh,
  merchantAvailability,
  requiresStockConfirmation,
  structuredAvailability,
} from "../supplier-stock";

const NOW = new Date("2026-12-10T12:00:00.000Z");
const hoursAgo = (hours: number) => new Date(NOW.getTime() - hours * 3_600_000);

describe("supplier stock — quantity unknown", () => {
  it("treats supplier listings with a non-positive count as unknown", () => {
    assert.equal(isQuantityUnknown({ inventorySource: "SUPPLIER_STOCK", quantity: 0 }), true);
    assert.equal(isQuantityUnknown({ inventorySource: "SUPPLIER_STOCK", quantity: -3 }), true);
  });

  it("never treats a known supplier count or own stock as unknown", () => {
    assert.equal(isQuantityUnknown({ inventorySource: "SUPPLIER_STOCK", quantity: 1 }), false);
    assert.equal(isQuantityUnknown({ inventorySource: "OWN_STOCK", quantity: 0 }), false);
    assert.equal(isQuantityUnknown({ inventorySource: "OWN_STOCK", quantity: 7 }), false);
  });
});

describe("supplier stock — availability", () => {
  it("exposes the four buyer-facing labels exactly", () => {
    assert.deepEqual(AVAILABILITY_LABELS, {
      IN_STOCK: "In stock",
      LIMITED_STOCK: "Limited stock",
      AVAILABLE_ON_ORDER: "Available on order",
      OUT_OF_STOCK: "Out of stock",
    });
    assert.equal(availabilityLabel("LIMITED_STOCK"), "Limited stock");
    assert.equal(availabilityLabel(null), null);
  });

  it("lets buyers order from every state except out of stock", () => {
    assert.equal(isPurchasableAvailability("IN_STOCK"), true);
    assert.equal(isPurchasableAvailability("LIMITED_STOCK"), true);
    assert.equal(isPurchasableAvailability("AVAILABLE_ON_ORDER"), true);
    assert.equal(isPurchasableAvailability("OUT_OF_STOCK"), false);
    assert.equal(isPurchasableAvailability(null), false);
    assert.equal(isPurchasableAvailability(undefined), false);
  });
});

describe("supplier stock — confirmation freshness (48h)", () => {
  it("accepts confirmations inside the window and rejects older ones", () => {
    assert.equal(STOCK_CONFIRMATION_MAX_AGE_HOURS, 48);
    assert.equal(isStockConfirmationFresh(hoursAgo(0), NOW), true);
    assert.equal(isStockConfirmationFresh(hoursAgo(47.9), NOW), true);
    assert.equal(isStockConfirmationFresh(hoursAgo(48), NOW), true, "exactly 48h is still valid");
    assert.equal(isStockConfirmationFresh(hoursAgo(48.1), NOW), false);
    assert.equal(isStockConfirmationFresh(hoursAgo(48 * 30), NOW), false);
  });

  it("rejects missing or unparseable confirmations — never fresh by default", () => {
    assert.equal(isStockConfirmationFresh(null, NOW), false);
    assert.equal(isStockConfirmationFresh(undefined, NOW), false);
    assert.equal(isStockConfirmationFresh("not-a-date", NOW), false);
  });

  it("does not accept a confirmation from the future as fresh", () => {
    const future = new Date(NOW.getTime() + 60_000);
    assert.equal(isStockConfirmationFresh(future, NOW), false);
  });
});

describe("supplier stock — requiresStockConfirmation", () => {
  const unknown = {
    inventorySource: "SUPPLIER_STOCK",
    quantity: 0,
    stockAvailability: "IN_STOCK" as const,
  };

  it("gates unknown-count supplier stock on a fresh confirmation", () => {
    assert.equal(requiresStockConfirmation({ ...unknown, stockConfirmedAt: null, now: NOW }), true);
    assert.equal(
      requiresStockConfirmation({ ...unknown, stockConfirmedAt: hoursAgo(72), now: NOW }),
      true
    );
    assert.equal(
      requiresStockConfirmation({ ...unknown, stockConfirmedAt: hoursAgo(1), now: NOW }),
      false
    );
  });

  it("never gates known-count supplier stock or own stock", () => {
    assert.equal(
      requiresStockConfirmation({
        inventorySource: "SUPPLIER_STOCK",
        quantity: 4,
        stockAvailability: "IN_STOCK",
        stockConfirmedAt: null,
        now: NOW,
      }),
      false
    );
    assert.equal(
      requiresStockConfirmation({
        inventorySource: "OWN_STOCK",
        quantity: 1,
        stockConfirmedAt: null,
        now: NOW,
      }),
      false
    );
  });

  it("never gates a listing that is out of stock (nothing to confirm for purchase)", () => {
    assert.equal(
      requiresStockConfirmation({
        ...unknown,
        stockAvailability: "OUT_OF_STOCK",
        stockConfirmedAt: hoursAgo(100),
        now: NOW,
      }),
      false
    );
  });
});

describe("supplier stock — estimated gross margin", () => {
  it("computes profit and margin in cents/bps when the purchase price is known", () => {
    const result = estimateGrossMargin(100_000, 60_000);
    assert.deepEqual(result, { grossProfitCents: 40_000, marginBps: 4_000 });
    assert.equal(estimateGrossMargin(100_000, 100_000)?.marginBps, 0);
    assert.equal(estimateGrossMargin(100_000, 150_000)?.grossProfitCents, -50_000);
  });

  it("refuses to fabricate an estimate without a purchase price", () => {
    assert.equal(estimateGrossMargin(100_000, null), null);
    assert.equal(estimateGrossMargin(100_000, undefined), null);
    assert.equal(estimateGrossMargin(0, 60_000), null);
    assert.equal(estimateGrossMargin(-1, 60_000), null);
  });
});

describe("supplier stock — structured data and merchant feed availability", () => {
  it("maps own stock from the exact quantity", () => {
    assert.equal(
      structuredAvailability({ inventorySource: "OWN_STOCK", quantity: 3 }),
      "https://schema.org/InStock"
    );
    assert.equal(
      structuredAvailability({ inventorySource: "OWN_STOCK", quantity: 0 }),
      "https://schema.org/OutOfStock"
    );
  });

  it("maps supplier stock from availability, never from an unknown count", () => {
    // quantity 0 = unknown; IN_STOCK must still read as in stock.
    assert.equal(
      structuredAvailability({
        inventorySource: "SUPPLIER_STOCK",
        quantity: 0,
        stockAvailability: "IN_STOCK",
        stockConfirmedAt: NOW, now: NOW,
      }),
      "https://schema.org/InStock"
    );
    assert.equal(
      structuredAvailability({
        inventorySource: "SUPPLIER_STOCK",
        quantity: 0,
        stockAvailability: "AVAILABLE_ON_ORDER",
      }),
      "https://schema.org/OutOfStock"
    );
    assert.equal(
      structuredAvailability({
        inventorySource: "SUPPLIER_STOCK",
        quantity: 5,
        stockAvailability: "OUT_OF_STOCK",
      }),
      "https://schema.org/OutOfStock"
    );
    assert.equal(
      structuredAvailability({ inventorySource: "SUPPLIER_STOCK", quantity: 0, stockAvailability: null }),
      "https://schema.org/OutOfStock"
    );
  });

  it("requires fresh confirmation for unknown supplier quantities; known counts remain purchasable", () => {
    const supplier = { inventorySource: "SUPPLIER_STOCK", quantity: 0, stockAvailability: "IN_STOCK" as const, now: NOW };
    assert.equal(merchantAvailability(supplier), "out_of_stock");
    assert.equal(merchantAvailability({ ...supplier, stockConfirmedAt: hoursAgo(49) }), "out_of_stock");
    assert.equal(merchantAvailability({ ...supplier, stockConfirmedAt: hoursAgo(48) }), "in_stock");
    assert.equal(merchantAvailability({ ...supplier, quantity: 3 }), "in_stock");
  });

  it("produces Google merchant availability values", () => {
    assert.equal(
      merchantAvailability({
        inventorySource: "SUPPLIER_STOCK",
        quantity: 0,
        stockAvailability: "LIMITED_STOCK",
        stockConfirmedAt: NOW, now: NOW,
      }),
      "in_stock"
    );
    assert.equal(
      merchantAvailability({
        inventorySource: "SUPPLIER_STOCK",
        quantity: 0,
        stockAvailability: "AVAILABLE_ON_ORDER",
      }),
      "out_of_stock"
    );
    assert.equal(merchantAvailability({ inventorySource: "OWN_STOCK", quantity: 0 }), "out_of_stock");
  });
});
