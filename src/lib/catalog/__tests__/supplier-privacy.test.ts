import assert from "node:assert/strict";
import { describe, it, mock, before, beforeEach } from "node:test";

mock.module("server-only", { namedExports: {} });

import {
  asCartStore,
  createFakeMarketplaceStore,
  type FakeMarketplaceStore,
} from "@/services/__tests__/fake-marketplace-store";

// The modules under test import `server-only`, so they must be imported
// AFTER the mock.module call below registers the substitute (static imports
// would hoist above it). `before()` runs once mocks are in place.
let PUBLIC_PRODUCT_SELECT: Record<string, unknown>;
let toPublicProduct: typeof import("@/lib/catalog/public-product")["toPublicProduct"];
let productMetadata: typeof import("@/lib/seo/product")["productMetadata"];
let productStructuredData: typeof import("@/lib/seo/product")["productStructuredData"];

/**
 * Supplier data privacy: name, contact, reference code, purchase price and
 * the confirmation timestamp are PRIVATE to the seller/admin. Every
 * buyer-facing projection must be built from an allowlist that excludes
 * them — this suite asserts the projections, not the intentions.
 */

const PRIVATE_KEYS = [
  "supplierName",
  "supplierContact",
  "supplierReferenceCode",
  "purchasePriceCents",
  "supplierPurchasePriceCents",
  "stockConfirmedAt",
  "listingSupplierDetail",
  "supplierDetail",
] as const;

before(async () => {
  ({ PUBLIC_PRODUCT_SELECT, toPublicProduct } = await import("@/lib/catalog/public-product"));
  ({ productMetadata, productStructuredData } = await import("@/lib/seo/product"));
});

function assertNoPrivateKeys(object: Record<string, unknown>, where: string) {
  for (const key of PRIVATE_KEYS) {
    assert.equal(key in object, false, `${where} must not expose "${key}"`);
  }
}

describe("public product projection", () => {
  it("PUBLIC_PRODUCT_SELECT never selects private supplier fields", () => {
    const selected = Object.keys(PUBLIC_PRODUCT_SELECT);
    for (const key of PRIVATE_KEYS) {
      assert.equal(selected.includes(key), false, `select must not include "${key}"`);
    }
    // Buyer-facing inventory state IS public (availability, not sourcing cost).
    assert.ok(selected.includes("inventorySource"));
    assert.ok(selected.includes("stockAvailability"));
  });

  it("toPublicProduct drops any private fields carried on the row", () => {
    const row = {
      id: "p-1",
      isFeatured: false,
      publishedAt: new Date(),
      slug: "supplier-blender",
      title: "Supplier blender",
      description: "A detailed listing description for the privacy test.",
      priceCents: 90_000,
      priceTiers: [],
      isNegotiable: false,
      condition: "GOOD",
      brand: null,
      size: null,
      sizeSystem: null,
      availableSizes: null,
      packSize: null,
      quantity: 0,
      inventorySource: "SUPPLIER_STOCK",
      stockAvailability: "IN_STOCK",
      contactPreference: "ANY",
      county: "Nairobi",
      subCounty: null,
      status: "ACTIVE",
      favoriteCount: 0,
      images: [],
      category: { id: "c-1", name: "Home", slug: "home", iconName: null },
      seller: { id: "s-1", businessName: "Private Supplier Shop" },
      // Private fields a careless join might attach:
      stockConfirmedAt: new Date(),
      supplierName: "Kariobangi Wholesale",
      supplierContact: "+254700000000",
      supplierReferenceCode: "SUP-0042",
      purchasePriceCents: 28_500,
      listingSupplierDetail: {
        supplierName: "Kariobangi Wholesale",
        purchasePriceCents: 28_500,
      },
    };

    const product = toPublicProduct(row as never);
    assertNoPrivateKeys(product as unknown as Record<string, unknown>, "toPublicProduct");
    // The availability state a shopper may see survives:
    assert.equal((product as { stockAvailability?: string }).stockAvailability, "IN_STOCK");
    assert.equal((product as { inventorySource?: string }).inventorySource, "SUPPLIER_STOCK");
  });
});

describe("SEO / merchant structured data", () => {
  const seoProduct = {
    slug: "supplier-blender",
    title: "Supplier blender",
    description: "A detailed listing description for the privacy test.",
    status: "ACTIVE",
    priceCents: 90_000,
    quantity: 0,
    inventorySource: "SUPPLIER_STOCK",
    stockAvailability: "AVAILABLE_ON_ORDER",
    condition: "GOOD",
    brand: null,
    county: "Nairobi",
    images: [{ url: "https://res.cloudinary.com/demo/image/upload/sample.jpg" }],
    category: { name: "Home", slug: "home" },
    // Private fields that must never leak into JSON-LD or metadata:
    stockConfirmedAt: new Date(),
    supplierName: "Kariobangi Wholesale",
    supplierContact: "+254700000000",
    purchasePriceCents: 28_500,
  } as never;

  it("productStructuredData carries availability but never supplier internals", () => {
    const structured = productStructuredData(seoProduct, true, "https://malihub.co.ke");
    assert.ok(structured);

    const serialized = JSON.stringify(structured);
    assert.equal(serialized.includes("Kariobangi"), false, "no supplier name");
    assert.equal(serialized.includes("+254"), false, "no supplier contact");
    assert.equal(serialized.includes("28500"), false, "no purchase price");
    assert.equal(serialized.includes("OutOfStock"), true, "undated available-on-order maps to OutOfStock");
  });

  it("productMetadata never embeds private supplier fields", () => {
    const metadata = productMetadata(seoProduct, true);
    const serialized = JSON.stringify(metadata);
    assert.equal(serialized.includes("Kariobangi"), false);
    assert.equal(serialized.includes("28500"), false);
    assert.equal(serialized.includes("stockConfirmedAt"), false);
  });
});

describe("cart lines", () => {
  let service: typeof import("@/services/cart-service");
  let store: FakeMarketplaceStore;

  before(async () => {
    service = await import("@/services/cart-service");
  });

  beforeEach(() => {
    store = createFakeMarketplaceStore();
  });

  it("getCart lines never carry supplier name, contact, price or confirmation time", async () => {
    const { randomUUID } = await import("node:crypto");
    const sellerId = randomUUID();
    const ownerId = randomUUID();
    const categoryId = randomUUID();
    const productId = randomUUID();
    const buyerId = "privacy-buyer";

    store.tables.users.set(ownerId, { id: ownerId, email: "s@example.com", role: "SELLER" });
    store.tables.sellers.set(sellerId, {
      id: sellerId,
      userId: ownerId,
      businessName: "Private Supplier Shop",
      slug: "private-supplier-shop",
      county: "Nairobi",
      verificationStatus: "VERIFIED",
    });
    store.tables.categories.set(categoryId, {
      id: categoryId,
      name: "Home",
      slug: "home",
    });
    store.tables.products.set(productId, {
      id: productId,
      sellerId,
      ownerId,
      categoryId,
      supplierProductId: null,
      inventorySource: "SUPPLIER_STOCK",
      stockAvailability: "IN_STOCK",
      stockConfirmedAt: new Date(),
      title: "Supplier blender",
      slug: "supplier-blender",
      description: "A detailed listing description for the privacy test.",
      priceCents: 90_000,
      priceTiers: [],
      isNegotiable: false,
      condition: "GOOD",
      brand: null,
      quantity: 0,
      contactPreference: "ANY",
      county: "Nairobi",
      subCounty: null,
      status: "ACTIVE",
      viewCount: 0,
      favoriteCount: 0,
      isFeatured: false,
      publishedAt: new Date(),
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    store.tables.listingSupplierDetails.set(productId, {
      id: randomUUID(),
      productId,
      supplierName: "Kariobangi Wholesale",
      supplierContact: "+254700000000",
      supplierReferenceCode: "SUP-0042",
      purchasePriceCents: 28_500,
      currency: "KES",
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    store.tables.cartItems.set(`${buyerId}:${productId}`, {
      id: randomUUID(),
      userId: buyerId,
      productId,
      quantity: 2,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const cart = await service.getCart(asCartStore(store), buyerId);

    assert.equal(cart.items.length, 1);
    const line = cart.items[0] as unknown as Record<string, unknown>;
    assertNoPrivateKeys(line, "CartLine");
    // What a shopper MAY see:
    assert.equal(line.availabilityLabel, "In stock");
    assert.equal(line.quantityUnknown, true);
    assert.equal(line.requiresStockConfirmation, false, "confirmation is fresh here");
  });
});
