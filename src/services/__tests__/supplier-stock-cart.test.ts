import { before, beforeEach, describe, it, mock } from "node:test";
import assert from "node:assert/strict";

mock.module("server-only", { namedExports: {} });

let service: typeof import("@/services/cart-service");

import {
  asCartStore,
  createFakeMarketplaceStore,
  seedCartItem,
  seedCategory,
  seedProduct,
  seedSeller,
  type FakeMarketplaceStore,
} from "./fake-marketplace-store";

/**
 * Cart behaviour for SUPPLIER_STOCK listings.
 *
 * Two contracts are pinned down here:
 *  - an unknown exact count (quantity 0) is NEVER capped against and NEVER
 *    rendered as a number — the cart carries availability flags instead;
 *  - known supplier counts are capped exactly like own stock, and an
 *    OUT_OF_STOCK listing can't be added or kept available in a cart.
 *
 * Normal own-stock behaviour is covered by cart-service.test.ts and is
 * asserted here only as the compatibility baseline (flags default off).
 */

let store: FakeMarketplaceStore;
let db: ReturnType<typeof asCartStore>;

const BUYER = "buyer-supplier";

function seedSupplierListing(overrides: {
  quantity: number;
  stockAvailability: string | null;
  stockConfirmedAt?: Date | null;
  status?: string;
}) {
  const seller = seedSeller(store, { userId: `seller-${Math.random().toString(36).slice(2)}` });
  const category = seedCategory(store);
  return seedProduct(store, {
    sellerId: seller.id,
    ownerId: seller.userId,
    categoryId: category.id,
    title: "Supplier sourced blender",
    quantity: overrides.quantity,
    priceCents: 90_000,
    status: overrides.status ?? "ACTIVE",
    inventorySource: "SUPPLIER_STOCK",
    stockAvailability: overrides.stockAvailability,
    // Explicit null must survive: `??` would swallow it and fake freshness.
    stockConfirmedAt:
      "stockConfirmedAt" in overrides ? overrides.stockConfirmedAt : new Date(),
  });
}

function seedOwnListing(quantity = 5) {
  const seller = seedSeller(store, { userId: `own-${Math.random().toString(36).slice(2)}` });
  const category = seedCategory(store);
  return seedProduct(store, {
    sellerId: seller.id,
    ownerId: seller.userId,
    categoryId: category.id,
    quantity,
    priceCents: 50_000,
    status: "ACTIVE",
    inventorySource: "OWN_STOCK",
    stockAvailability: null,
  });
}

before(async () => {
  service = await import("@/services/cart-service");
});

beforeEach(() => {
  store = createFakeMarketplaceStore();
  db = asCartStore(store);
});

describe("cart — supplier stock with an unknown exact count", () => {
  it("accepts adds with no numeric cap and merges them like any other line", async () => {
    const product = seedSupplierListing({ quantity: 0, stockAvailability: "IN_STOCK" });

    let cart = await service.addToCart(db, BUYER, product.id, 5);
    assert.equal(cart.items[0]!.quantity, 5);

    // A second add of 5 would trip the cap on own stock of quantity 5 —
    // there is no exact supplier count to cap against, so it must merge.
    cart = await service.addToCart(db, BUYER, product.id, 5);
    assert.equal(cart.items[0]!.quantity, 10);
    assert.equal(store.tables.products.get(product.id)!.quantity, 0, "cart never writes product stock");
  });

  it("flags the line for confirmation while the seller's confirmation is stale", async () => {
    const product = seedSupplierListing({
      quantity: 0,
      stockAvailability: "IN_STOCK",
      stockConfirmedAt: new Date(Date.now() - 49 * 3_600_000),
    });
    seedCartItem(store, BUYER, product.id, 2);

    const cart = await service.getCart(db, BUYER);
    const line = cart.items[0]!;
    assert.equal(line.quantityUnknown, true);
    assert.equal(line.requiresStockConfirmation, true);
    assert.equal(line.confirmationRequested, false);
    assert.equal(line.stockAvailable, 0, "the unknown count is never rendered as stock");
    assert.equal(line.isAvailable, true, "an in-stock supplier line stays buyable in the cart");
    assert.equal(line.availabilityLabel, "In stock");
    // The buyer-facing cart line must not leak private supplier fields.
    assert.equal("supplierName" in line, false);
    assert.equal("purchasePriceCents" in line, false);
    assert.equal("stockConfirmedAt" in line, false);
  });

  it("stops requiring confirmation once the seller's confirmation is fresh", async () => {
    const product = seedSupplierListing({
      quantity: 0,
      stockAvailability: "IN_STOCK",
      stockConfirmedAt: new Date(),
    });
    seedCartItem(store, BUYER, product.id, 2);

    const cart = await service.getCart(db, BUYER);
    assert.equal(cart.items[0]!.requiresStockConfirmation, false);
    assert.equal(cart.items[0]!.quantityUnknown, true);
  });

  it("marks the buyer's pending confirmation request on the line", async () => {
    const product = seedSupplierListing({
      quantity: 0,
      stockAvailability: "IN_STOCK",
      stockConfirmedAt: null,
    });
    seedCartItem(store, BUYER, product.id, 2);
    store.tables.stockConfirmationRequests.set("req-1", {
      id: "req-1",
      productId: product.id,
      buyerId: BUYER,
      status: "PENDING",
      requestedAt: new Date(),
      resolvedAt: null,
    });

    const cart = await service.getCart(db, BUYER);
    assert.equal(cart.items[0]!.confirmationRequested, true);
    // A pending request is not a confirmation — still gated until the seller acts.
    assert.equal(cart.items[0]!.requiresStockConfirmation, true);
  });

  it("blocks a buyer whose cart line went OUT_OF_STOCK after it was added", async () => {
    const product = seedSupplierListing({ quantity: 0, stockAvailability: "IN_STOCK" });
    seedCartItem(store, BUYER, product.id, 3);

    // Seller marks it out of stock between add and checkout.
    store.tables.products.get(product.id)!.stockAvailability = "OUT_OF_STOCK";

    const cart = await service.getCart(db, BUYER);
    const line = cart.items[0]!;
    assert.equal(line.isAvailable, false);
    assert.equal(line.stockAvailable, 0);
    assert.equal(line.availabilityLabel, "Out of stock");
  });

  it("rejects adding a listing that is out of stock", async () => {
    const product = seedSupplierListing({ quantity: 0, stockAvailability: "OUT_OF_STOCK" });

    await assert.rejects(
      () => service.addToCart(db, BUYER, product.id, 1),
      (error: unknown) =>
        error instanceof service.CartError && error.code === "unavailable"
    );
  });
});

describe("cart — supplier stock with a known exact count", () => {
  it("caps the line against the known count exactly like own stock", async () => {
    const product = seedSupplierListing({ quantity: 3, stockAvailability: "IN_STOCK" });

    await service.addToCart(db, BUYER, product.id, 3);

    await assert.rejects(
      () => service.addToCart(db, BUYER, product.id, 1),
      (error: unknown) =>
        error instanceof service.CartError && error.code === "unavailable"
    );

    await assert.rejects(
      () => service.updateCartItem(db, BUYER, product.id, 4),
      (error: unknown) =>
        error instanceof service.CartError && error.code === "unavailable"
    );

    const cart = await service.getCart(db, BUYER);
    assert.equal(cart.items[0]!.quantityUnknown, false);
    assert.equal(cart.items[0]!.requiresStockConfirmation, false, "known counts never gate on confirmation");
    assert.equal(cart.items[0]!.stockAvailable, 3);
  });

  it("treats a known supplier listing at zero as OUT_OF_STOCK, not as unknown stock", async () => {
    const product = seedSupplierListing({ quantity: 0, stockAvailability: "OUT_OF_STOCK" });

    await assert.rejects(
      () => service.addToCart(db, BUYER, product.id, 1),
      (error: unknown) =>
        error instanceof service.CartError && error.code === "unavailable"
    );
  });
});

describe("cart — own stock compatibility (unchanged behaviour)", () => {
  it("keeps the historic cap and default-off supplier flags on own stock", async () => {
    const product = seedOwnListing(4);

    await service.addToCart(db, BUYER, product.id, 4);
    await assert.rejects(
      () => service.addToCart(db, BUYER, product.id, 1),
      (error: unknown) =>
        error instanceof service.CartError && error.code === "unavailable"
    );

    const cart = await service.getCart(db, BUYER);
    const line = cart.items[0]!;
    assert.equal(line.quantityUnknown, false);
    assert.equal(line.requiresStockConfirmation, false);
    assert.equal(line.confirmationRequested, false);
    assert.equal(line.stockAvailable, 4);
    assert.equal(line.availabilityLabel, null, "own stock keeps showing the exact quantity");
  });

  it("never marks own stock unavailable while the count is positive", async () => {
    const product = seedOwnListing(2);
    seedCartItem(store, BUYER, product.id, 1);

    const cart = await service.getCart(db, BUYER);
    assert.equal(cart.items[0]!.isAvailable, true);
  });
});
