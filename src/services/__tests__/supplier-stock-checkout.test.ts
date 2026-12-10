import { before, beforeEach, describe, it, mock } from "node:test";
import assert from "node:assert/strict";

mock.module("server-only", { namedExports: {} });

let service: typeof import("@/services/order-service");

import {
  asOrderStore,
  createFakeMarketplaceStore,
  seedCartItem,
  seedCategory,
  seedProduct,
  seedProfile,
  seedSeller,
  type FakeMarketplaceStore,
} from "./fake-marketplace-store";

/**
 * Checkout for SUPPLIER_STOCK listings, against the real service with only
 * the database substituted.
 *
 * The invariants under test:
 *  - an unknown exact count NEVER decrements product.quantity and can never
 *    be sold out by a purchase — availability only moves when the seller
 *    confirms or marks it out of stock;
 *  - unknown-count stock requires a fresh (48h) seller confirmation before
 *    payment, or the checkout aborts with `confirmation_required`;
 *  - known supplier counts are guarded exactly like own stock, and a count
 *    that reaches zero flips availability to OUT_OF_STOCK;
 *  - an OUT_OF_STOCK listing can't be bought;
 *  - own-stock checkout semantics are byte-for-byte unchanged.
 */

let store: FakeMarketplaceStore;
let db: ReturnType<typeof asOrderStore>;

const BUYER_A = "buyer-a";
const BUYER_B = "buyer-b";

const CONFIRMED = new Date();
const STALE = new Date(Date.now() - 49 * 3_600_000);

function seedSupplierListing(
  overrides: {
    quantity: number;
    stockAvailability: string | null;
    stockConfirmedAt?: Date | null;
    status?: string;
    priceCents?: number;
  },
  sellerUserId = `seller-${Math.random().toString(36).slice(2)}`
) {
  seedProfile(store, sellerUserId, "Supplier Seller");
  const seller = seedSeller(store, { userId: sellerUserId });
  const category = seedCategory(store, `cat-${sellerUserId}`);
  return seedProduct(store, {
    sellerId: seller.id,
    ownerId: seller.userId,
    categoryId: category.id,
    title: "Supplier sourced speaker",
    quantity: overrides.quantity,
    priceCents: overrides.priceCents ?? 120_000,
    status: overrides.status ?? "ACTIVE",
    inventorySource: "SUPPLIER_STOCK",
    stockAvailability: overrides.stockAvailability,
    stockConfirmedAt: overrides.stockConfirmedAt ?? null,
  });
}

function seedOwnListing(quantity = 5, sellerUserId = `own-${Math.random().toString(36).slice(2)}`) {
  seedProfile(store, sellerUserId, "Own Stock Seller");
  const seller = seedSeller(store, { userId: sellerUserId });
  const category = seedCategory(store, `cat-${sellerUserId}`);
  return seedProduct(store, {
    sellerId: seller.id,
    ownerId: seller.userId,
    categoryId: category.id,
    quantity,
    priceCents: 75_000,
    status: "ACTIVE",
    inventorySource: "OWN_STOCK",
    stockAvailability: null,
  });
}

function productRow(id: string) {
  return store.tables.products.get(id)!;
}

before(async () => {
  service = await import("@/services/order-service");
});

beforeEach(() => {
  store = createFakeMarketplaceStore();
  db = asOrderStore(store);
  seedProfile(store, BUYER_A, "Emmanuel Yegon");
  seedProfile(store, BUYER_B, "Grace Atieno");
});

describe("checkout — supplier stock with an unknown exact count", () => {
  it("requires a fresh confirmation before payment and creates nothing without it", async () => {
    const product = seedSupplierListing({ quantity: 0, stockAvailability: "IN_STOCK", stockConfirmedAt: null });
    seedCartItem(store, BUYER_A, product.id, 2);

    await assert.rejects(
      () => service.checkoutCart(db, BUYER_A),
      (error: unknown) =>
        error instanceof service.OrderError && error.code === "confirmation_required"
    );

    assert.equal(store.tables.orders.size, 0, "no order without confirmation");
    assert.equal(productRow(product.id).quantity, 0, "nothing to decrement");
    assert.equal(productRow(product.id).stockAvailability, "IN_STOCK");
  });

  it("rejects an expired confirmation the same way (48h expiry)", async () => {
    const product = seedSupplierListing({
      quantity: 0,
      stockAvailability: "IN_STOCK",
      stockConfirmedAt: STALE,
    });
    seedCartItem(store, BUYER_A, product.id, 1);

    await assert.rejects(
      () => service.checkoutCart(db, BUYER_A),
      (error: unknown) =>
        error instanceof service.OrderError && error.code === "confirmation_required"
    );
    assert.equal(store.tables.orders.size, 0);
  });

  it("completes with a fresh confirmation WITHOUT decrementing or selling out", async () => {
    const product = seedSupplierListing({
      quantity: 0,
      stockAvailability: "IN_STOCK",
      stockConfirmedAt: CONFIRMED,
    });
    seedCartItem(store, BUYER_A, product.id, 3);

    const result = await service.checkoutCart(db, BUYER_A);

    assert.equal(result.orders.length, 1);
    assert.equal(store.tables.orders.size, 1);
    // The unknown count is never decremented — there is no number to move.
    assert.equal(productRow(product.id).quantity, 0);
    // One purchase must NOT flip unknown supplier stock to sold out.
    assert.equal(productRow(product.id).stockAvailability, "IN_STOCK");

    // …and the listing stays purchasable for the next buyer with their own
    // confirmation, proving it did not auto-sold-out after one purchase.
    seedCartItem(store, BUYER_B, product.id, 1);
    const second = await service.checkoutCart(db, BUYER_B);
    assert.equal(second.orders.length, 1);
    assert.equal(productRow(product.id).stockAvailability, "IN_STOCK");
    assert.equal(productRow(product.id).quantity, 0);
  });

  it("blocks an unknown-count listing the seller marked OUT_OF_STOCK", async () => {
    const product = seedSupplierListing({
      quantity: 0,
      stockAvailability: "OUT_OF_STOCK",
      stockConfirmedAt: CONFIRMED,
    });
    seedCartItem(store, BUYER_A, product.id, 1);

    await assert.rejects(
      () => service.checkoutCart(db, BUYER_A),
      (error: unknown) =>
        error instanceof service.OrderError && error.code === "unavailable"
    );
    assert.equal(store.tables.orders.size, 0);
    assert.equal(productRow(product.id).stockAvailability, "OUT_OF_STOCK");
  });
});

describe("checkout — supplier stock with a known exact count", () => {
  it("decrements the count but does not flip availability while stock remains", async () => {
    const product = seedSupplierListing({ quantity: 5, stockAvailability: "IN_STOCK", stockConfirmedAt: CONFIRMED });
    seedCartItem(store, BUYER_A, product.id, 2);

    await service.checkoutCart(db, BUYER_A);

    assert.equal(productRow(product.id).quantity, 3);
    assert.equal(productRow(product.id).stockAvailability, "IN_STOCK", "still in stock");
  });

  it("moves availability to OUT_OF_STOCK when the known count is exhausted", async () => {
    const product = seedSupplierListing({ quantity: 1, stockAvailability: "IN_STOCK", stockConfirmedAt: CONFIRMED });
    seedCartItem(store, BUYER_A, product.id, 1);

    await service.checkoutCart(db, BUYER_A);

    assert.equal(productRow(product.id).quantity, 0);
    assert.equal(productRow(product.id).stockAvailability, "OUT_OF_STOCK", "known stock follows the real count");
  });

  it("never double-sells the last known unit across two buyers", async () => {
    const product = seedSupplierListing({ quantity: 1, stockAvailability: "IN_STOCK", stockConfirmedAt: CONFIRMED });
    seedCartItem(store, BUYER_A, product.id, 1);
    seedCartItem(store, BUYER_B, product.id, 1);

    await service.checkoutCart(db, BUYER_A);

    await assert.rejects(
      () => service.checkoutCart(db, BUYER_B),
      (error: unknown) =>
        error instanceof service.OrderError && error.code === "unavailable"
    );

    const orderItems = [...store.tables.orderItems.values()].filter((i) => i.productId === product.id);
    assert.equal(orderItems.length, 1, "exactly one order claims the last unit");
    assert.equal(productRow(product.id).quantity, 0);
  });

  it("rolls back when a known supplier count is stolen mid-checkout", async () => {
    const product = seedSupplierListing({ quantity: 2, stockAvailability: "IN_STOCK", stockConfirmedAt: CONFIRMED });
    seedCartItem(store, BUYER_A, product.id, 2);

    // Simulate a rival checkout taking the last unit between our pre-read
    // and the guarded decrement (the hook commits inside $transaction).
    store.beforeTransaction = () => {
      productRow(product.id).quantity = 0;
    };

    await assert.rejects(
      () => service.checkoutCart(db, BUYER_A),
      (error: unknown) =>
        error instanceof service.OrderError && error.code === "unavailable"
    );
    store.beforeTransaction = null;

    assert.equal(store.tables.orders.size, 0, "the whole checkout rolled back");
    assert.equal(store.tables.orderItems.size, 0);
  });
});

describe("checkout — own stock compatibility (unchanged behaviour)", () => {
  it("decrements own stock exactly as before and never touches availability", async () => {
    const product = seedOwnListing(5);
    seedCartItem(store, BUYER_A, product.id, 2);

    await service.checkoutCart(db, BUYER_A);

    assert.equal(productRow(product.id).quantity, 3);
    assert.equal(productRow(product.id).stockAvailability, null, "own stock has no availability state");
    assert.equal(store.tables.orders.size, 1);
  });

  it("still rejects an own-stock listing that sold out mid-checkout", async () => {
    const product = seedOwnListing(2);
    seedCartItem(store, BUYER_A, product.id, 2);

    store.beforeTransaction = () => {
      productRow(product.id).quantity = 0;
    };

    await assert.rejects(
      () => service.checkoutCart(db, BUYER_A),
      (error: unknown) =>
        error instanceof service.OrderError && error.code === "unavailable"
    );
    store.beforeTransaction = null;
    assert.equal(store.tables.orders.size, 0);
  });

  it("blocks a cart quantity above the own-stock count", async () => {
    const product = seedOwnListing(1);
    seedCartItem(store, BUYER_A, product.id, 1);
    // Force an oversized cart row past the service's own add-time cap
    // (simulates the listing's stock dropping after the add).
    productRow(product.id).quantity = 0;

    await assert.rejects(
      () => service.checkoutCart(db, BUYER_A),
      (error: unknown) =>
        error instanceof service.OrderError && error.code === "unavailable"
    );
    assert.equal(store.tables.orders.size, 0);
  });
});
