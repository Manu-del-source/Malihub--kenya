import { before, beforeEach, describe, it, mock } from "node:test";
import assert from "node:assert/strict";

import {
  createFakeMarketplaceStore,
  seedCategory,
  seedProduct,
  seedSeller,
  seedUser,
  type FakeMarketplaceStore,
} from "./fake-marketplace-store";

/**
 * Supplier inventory operations against the real `@/modules/inventory`
 * service, with only the database substituted (and `@/lib/prisma` mocked at
 * the module boundary so notifications/audit write into the same fake).
 *
 * What these pin down:
 *  - conversion never invents a quantity and never stamps a confirmation;
 *  - availability edits refresh or clear the 48h confirmation correctly;
 *  - confirmations resolve pending buyer requests and notify them, and are
 *    owner/admin-only;
 *  - purchase prices live ONLY on `listing_supplier_details` — audit
 *    metadata never carries an amount;
 *  - buyer confirmation requests are idempotent and only apply to unknown-
 *    count supplier listings.
 */

const store: FakeMarketplaceStore = createFakeMarketplaceStore();

mock.module("server-only", { namedExports: {} });
mock.module("@/lib/prisma", { namedExports: { prisma: store } });

let service: typeof import("@/modules/inventory/service");

const OWNER = "seller-owner";
const INTRUDER = "seller-intruder";
const ADMIN = "admin-user";
const BUYER = "buyer-requester";

function asDb() {
  return store as unknown as import("@/modules/inventory/service").InventoryStore;
}

const ownerActor = { userId: OWNER, isAdmin: false };
const intruderActor = { userId: INTRUDER, isAdmin: false };
const adminActor = { userId: ADMIN, isAdmin: true };

function seedOwnListing(quantity = 5) {
  seedUser(store, { id: OWNER, role: "SELLER" });
  seedUser(store, { id: INTRUDER, role: "SELLER" });
  seedUser(store, { id: ADMIN, role: "ADMIN" });
  seedUser(store, { id: BUYER, role: "BUYER" });
  const seller = seedSeller(store, { userId: OWNER });
  const category = seedCategory(store);
  return seedProduct(store, {
    sellerId: seller.id,
    ownerId: OWNER,
    categoryId: category.id,
    title: "Own stock listing",
    quantity,
    priceCents: 100_000,
    status: "ACTIVE",
    inventorySource: "OWN_STOCK",
    stockAvailability: null,
  });
}

function seedSupplierListing(
  overrides: { quantity?: number; stockAvailability?: string | null; stockConfirmedAt?: Date | null; status?: string } = {}
) {
  const product = seedOwnListing(5);
  store.tables.products.set(product.id, {
    ...product,
    inventorySource: "SUPPLIER_STOCK",
    stockAvailability: overrides.stockAvailability ?? "IN_STOCK",
    stockConfirmedAt: overrides.stockConfirmedAt ?? null,
    quantity: overrides.quantity ?? 0,
    status: overrides.status ?? "ACTIVE",
  });
  return store.tables.products.get(product.id)!;
}

function auditActions() {
  return [...store.tables.auditLogs.values()].map((row) => row.action);
}

before(async () => {
  service = await import("@/modules/inventory/service");
});

beforeEach(() => {
  for (const table of Object.values(store.tables)) table.clear();
  store.operations.length = 0;
});

describe("convert listing → supplier stock", () => {
  it("converts without inventing a quantity and without stamping a confirmation", async () => {
    const product = seedOwnListing(5);

    const result = await service.convertListingToSupplierStock(asDb(), {
      productId: product.id,
      availability: "LIMITED_STOCK",
      knownQuantity: null,
      actor: ownerActor,
    });

    assert.equal(result.inventorySource, "SUPPLIER_STOCK");
    assert.equal(result.quantity, 0, "unknown count is stored as 0, never as the old own-stock number");
    assert.equal(result.requiresConfirmation, true);

    const row = store.tables.products.get(product.id)!;
    assert.equal(row.inventorySource, "SUPPLIER_STOCK");
    assert.equal(row.quantity, 0);
    assert.equal(row.stockAvailability, "LIMITED_STOCK");
    assert.equal(row.stockConfirmedAt, null, "conversion is not a confirmation");
    assert.ok(auditActions().includes("listing.supplier_stock_converted"));
  });

  it("keeps a known quantity when the seller supplies one", async () => {
    const product = seedOwnListing(5);

    await service.convertListingToSupplierStock(asDb(), {
      productId: product.id,
      availability: "IN_STOCK",
      knownQuantity: 7,
      actor: ownerActor,
    });

    assert.equal(store.tables.products.get(product.id)!.quantity, 7);
  });

  it("refuses a second conversion", async () => {
    const product = seedSupplierListing();

    await assert.rejects(
      () =>
        service.convertListingToSupplierStock(asDb(), {
          productId: product.id,
          availability: "IN_STOCK",
          actor: ownerActor,
        }),
      (error: unknown) =>
        error instanceof service.InventoryServiceError && error.code === "invalid"
    );
  });

  it("rejects an unknown availability value", async () => {
    const product = seedOwnListing();

    await assert.rejects(
      () =>
        service.convertListingToSupplierStock(asDb(), {
          productId: product.id,
          availability: "SOMETIMES_AVAILABLE" as never,
          actor: ownerActor,
        }),
      (error: unknown) =>
        error instanceof service.InventoryServiceError && error.code === "invalid"
    );
    assert.equal(store.tables.products.get(product.id)!.inventorySource, "OWN_STOCK");
  });

  it("denies conversion to anyone but the owner or an admin", async () => {
    const product = seedOwnListing();

    await assert.rejects(
      () =>
        service.convertListingToSupplierStock(asDb(), {
          productId: product.id,
          availability: "IN_STOCK",
          actor: intruderActor,
        }),
      (error: unknown) =>
        error instanceof service.InventoryServiceError && error.code === "forbidden"
    );
    assert.equal(store.tables.products.get(product.id)!.inventorySource, "OWN_STOCK");

    // Support workflows: an administrator may convert on the seller's behalf.
    await service.convertListingToSupplierStock(asDb(), {
      productId: product.id,
      availability: "IN_STOCK",
      actor: adminActor,
    });
    assert.equal(store.tables.products.get(product.id)!.inventorySource, "SUPPLIER_STOCK");
  });
});

describe("mark restocked / out of stock", () => {
  it("restocking refreshes the confirmation window", async () => {
    const stale = new Date(Date.now() - 100 * 3_600_000);
    const product = seedSupplierListing({ stockConfirmedAt: stale });

    const result = await service.setListingAvailability(asDb(), {
      productId: product.id,
      availability: "IN_STOCK",
      actor: ownerActor,
    });

    assert.equal(result.stockAvailability, "IN_STOCK");
    assert.ok(
      (result.stockConfirmedAt?.getTime() ?? 0) > stale.getTime(),
      "declaring 'in stock again' IS a fresh confirmation"
    );
    assert.ok(auditActions().includes("listing.availability_updated"));
  });

  it("out of stock clears the confirmation so nothing rides an old one", async () => {
    const product = seedSupplierListing({ stockConfirmedAt: new Date() });

    const result = await service.setListingAvailability(asDb(), {
      productId: product.id,
      availability: "OUT_OF_STOCK",
      actor: ownerActor,
    });

    assert.equal(result.stockAvailability, "OUT_OF_STOCK");
    assert.equal(result.stockConfirmedAt, null);
    assert.equal(store.tables.products.get(product.id)!.stockConfirmedAt, null);
  });

  it("refuses availability edits on own-stock listings and for strangers", async () => {
    const own = seedOwnListing();

    await assert.rejects(
      () =>
        service.setListingAvailability(asDb(), {
          productId: own.id,
          availability: "IN_STOCK",
          actor: ownerActor,
        }),
      (error: unknown) =>
        error instanceof service.InventoryServiceError && error.code === "not_supplier_stock"
    );

    const supplier = seedSupplierListing();
    await assert.rejects(
      () =>
        service.setListingAvailability(asDb(), {
          productId: supplier.id,
          availability: "OUT_OF_STOCK",
          actor: intruderActor,
        }),
      (error: unknown) =>
        error instanceof service.InventoryServiceError && error.code === "forbidden"
    );
    assert.equal(store.tables.products.get(supplier.id)!.stockAvailability, "IN_STOCK");
  });
});

describe("confirm availability without editing the listing", () => {
  it("stamps the confirmation, resolves pending requests and notifies those buyers", async () => {
    const product = seedSupplierListing({ stockConfirmedAt: null });
    store.tables.stockConfirmationRequests.set("req-1", {
      id: "req-1",
      productId: product.id,
      buyerId: BUYER,
      status: "PENDING",
      requestedAt: new Date(),
      resolvedAt: null,
    });

    const result = await service.confirmListingAvailability(asDb(), {
      productId: product.id,
      actor: ownerActor,
    });

    assert.deepEqual(result.notifiedBuyerIds, [BUYER]);
    const row = store.tables.stockConfirmationRequests.get("req-1")!;
    assert.equal(row.status, "CONFIRMED");
    assert.ok(row.resolvedAt instanceof Date);

    const confirmedAt = store.tables.products.get(product.id)!.stockConfirmedAt;
    assert.ok(confirmedAt instanceof Date, "confirmation stamped");

    const buyerNotice = [...store.tables.notifications.values()].find(
      (n) => n.userId === BUYER && n.title === "Availability confirmed"
    );
    assert.ok(buyerNotice, "the requesting buyer is told checkout is unblocked");
    assert.ok(auditActions().includes("listing.stock_confirmed"));
  });

  it("is owner/admin-only and supplier-stock-only", async () => {
    const product = seedSupplierListing();

    await assert.rejects(
      () => service.confirmListingAvailability(asDb(), { productId: product.id, actor: intruderActor }),
      (error: unknown) =>
        error instanceof service.InventoryServiceError && error.code === "forbidden"
    );

    const own = seedOwnListing();
    await assert.rejects(
      () => service.confirmListingAvailability(asDb(), { productId: own.id, actor: ownerActor }),
      (error: unknown) =>
        error instanceof service.InventoryServiceError && error.code === "not_supplier_stock"
    );

    await service.confirmListingAvailability(asDb(), { productId: product.id, actor: adminActor });
    assert.ok(store.tables.products.get(product.id)!.stockConfirmedAt instanceof Date);
  });
});

describe("supplier purchase price (private)", () => {
  it("upserts the price onto the private detail row and can clear it", async () => {
    const product = seedSupplierListing();

    const set = await service.updateSupplierPurchasePrice(asDb(), {
      productId: product.id,
      purchasePriceCents: 28_500,
      actor: ownerActor,
    });
    assert.equal(set.purchasePriceCents, 28_500);
    const detail = [...store.tables.listingSupplierDetails.values()].find(
      (row) => row.productId === product.id
    );
    assert.ok(detail, "the private detail row holds the cost");
    assert.equal(detail!.purchasePriceCents, 28_500);

    const cleared = await service.updateSupplierPurchasePrice(asDb(), {
      productId: product.id,
      purchasePriceCents: null,
      actor: ownerActor,
    });
    assert.equal(cleared.purchasePriceCents, null);
    const clearedDetail = [...store.tables.listingSupplierDetails.values()].find(
      (row) => row.productId === product.id
    );
    assert.equal(clearedDetail!.purchasePriceCents, null);
  });

  it("never writes the amount into the audit log", async () => {
    const product = seedSupplierListing();

    await service.updateSupplierPurchasePrice(asDb(), {
      productId: product.id,
      purchasePriceCents: 28_500,
      actor: ownerActor,
    });

    const audit = [...store.tables.auditLogs.values()].find(
      (row) => row.action === "listing.supplier_price_updated"
    );
    assert.ok(audit);
    const serialized = JSON.stringify(audit!.metadata ?? {});
    assert.equal(serialized.includes("28500"), false, "no amount in metadata");
    assert.equal(serialized.includes("purchasePrice"), false, "no price key in metadata");
  });

  it("refuses price edits for strangers and on own-stock listings", async () => {
    const product = seedSupplierListing();

    await assert.rejects(
      () =>
        service.updateSupplierPurchasePrice(asDb(), {
          productId: product.id,
          purchasePriceCents: 1_000,
          actor: intruderActor,
        }),
      (error: unknown) =>
        error instanceof service.InventoryServiceError && error.code === "forbidden"
    );

    const own = seedOwnListing();
    await assert.rejects(
      () =>
        service.updateSupplierPurchasePrice(asDb(), {
          productId: own.id,
          purchasePriceCents: 1_000,
          actor: ownerActor,
        }),
      (error: unknown) =>
        error instanceof service.InventoryServiceError && error.code === "not_supplier_stock"
    );
  });
});

describe("buyer availability-confirmation request", () => {
  it("creates one pending request, notifies the seller, and is idempotent", async () => {
    const product = seedSupplierListing({ quantity: 0, stockConfirmedAt: null });

    const first = await service.requestStockConfirmation(asDb(), {
      productId: product.id,
      buyerId: BUYER,
    });
    assert.equal(first.state, "requested");

    const second = await service.requestStockConfirmation(asDb(), {
      productId: product.id,
      buyerId: BUYER,
    });
    assert.equal(second.state, "already_requested");

    const rows = [...store.tables.stockConfirmationRequests.values()].filter(
      (row) => row.productId === product.id && row.buyerId === BUYER
    );
    assert.equal(rows.length, 1, "no duplicate PENDING rows");

    const sellerNotice = [...store.tables.notifications.values()].find(
      (n) => n.userId === OWNER && n.type === "STOCK_CONFIRMATION"
    );
    assert.ok(sellerNotice, "the seller is asked to confirm");
  });

  it("applies only to unknown-count supplier stock", async () => {
    const own = seedOwnListing();
    await assert.rejects(
      () => service.requestStockConfirmation(asDb(), { productId: own.id, buyerId: BUYER }),
      (error: unknown) =>
        error instanceof service.InventoryServiceError && error.code === "not_applicable"
    );

    const knownSupplier = seedSupplierListing({ quantity: 6 });
    await assert.rejects(
      () =>
        service.requestStockConfirmation(asDb(), {
          productId: knownSupplier.id,
          buyerId: BUYER,
        }),
      (error: unknown) =>
        error instanceof service.InventoryServiceError && error.code === "not_applicable"
    );

    const inactive = seedSupplierListing({ quantity: 0, status: "INACTIVE" });
    await assert.rejects(
      () => service.requestStockConfirmation(asDb(), { productId: inactive.id, buyerId: BUYER }),
      (error: unknown) =>
        error instanceof service.InventoryServiceError && error.code === "not_found"
    );
  });

  it("a seller confirmation after a request opens the checkout window", async () => {
    const product = seedSupplierListing({ quantity: 0, stockConfirmedAt: null });
    await service.requestStockConfirmation(asDb(), { productId: product.id, buyerId: BUYER });

    // Still gated before the seller acts.
    const before = store.tables.products.get(product.id)!;
    const { requiresStockConfirmation } = await import("@/lib/inventory/supplier-stock");
    const gateState = (row: NonNullable<ReturnType<typeof store.tables.products.get>>) => ({
      inventorySource: row.inventorySource ?? "OWN_STOCK",
      quantity: row.quantity,
      stockAvailability: row.stockAvailability as import("@prisma/client").ListingAvailability | null,
      stockConfirmedAt: row.stockConfirmedAt,
    });
    assert.equal(requiresStockConfirmation(gateState(before)), true);

    await service.confirmListingAvailability(asDb(), { productId: product.id, actor: ownerActor });

    const after = store.tables.products.get(product.id)!;
    assert.equal(
      requiresStockConfirmation(gateState(after)),
      false,
      "confirmation unblocks checkout until it expires 48h later"
    );
  });
});
