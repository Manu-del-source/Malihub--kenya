import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { listingSchema } from "../listing";

/**
 * Listing form validation for the two inventory sources.
 *
 * The contract these pin down:
 *  - OWN_STOCK keeps the historic exact-quantity rule (and the historic
 *    "omit quantity → service defaults to 1" compatibility for older API
 *    clients), and can never carry a supplier availability;
 *  - SUPPLIER_STOCK makes quantity optional (blank = unknown count, stored
 *    as 0 by the service) but requires an availability;
 *  - private supplier fields are accepted and optional.
 */

// The image validator reads the cloud name at call time and fails closed
// when unconfigured (same pattern upload-security.test.ts uses).
process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME = "malihub-kenya";
const OWN_IMAGE = "https://res.cloudinary.com/malihub-kenya/image/upload/v1/photo.jpg";

const base = {
  title: "Used Bosch fridge, 200L",
  description: "A perfectly detailed listing description for validation tests.",
  categorySlug: "home-appliances",
  condition: "GOOD" as const,
  brand: "",
  priceCents: 45_000,
  priceTiers: [],
  isNegotiable: false,
  county: "Nairobi" as const,
  town: "",
  contactPreference: "ANY" as const,
  images: [
    {
      url: OWN_IMAGE,
      cloudinaryId: "abc123",
    },
  ],
  status: "DRAFT" as const,
};

function parse(input: Record<string, unknown>) {
  return listingSchema.safeParse(input);
}

describe("listing validation — own stock (legacy behaviour preserved)", () => {
  it("accepts a legacy payload without inventorySource and defaults it to OWN_STOCK", () => {
    const result = parse({ ...base, quantity: 3 });
    assert.equal(result.success, true);
    if (!result.success) return;
    assert.equal(result.data.inventorySource, "OWN_STOCK");
    assert.equal(result.data.quantity, 3);
  });

  it("still accepts a legacy payload that omits quantity entirely (service defaults to 1)", () => {
    const result = parse({ ...base });
    assert.equal(result.success, true);
    if (!result.success) return;
    assert.equal(result.data.inventorySource, "OWN_STOCK");
    assert.equal(result.data.quantity, undefined);
  });

  it("rejects an explicit zero quantity for own stock — exact stock is mandatory", () => {
    const result = parse({ ...base, quantity: 0 });
    assert.equal(result.success, false);
    if (result.success) return;
    const message = result.error.flatten().fieldErrors.quantity?.[0];
    assert.match(String(message), /exact available quantity/i);
  });

  it("rejects a blank quantity input for own stock (cleared field coerces to 0)", () => {
    const result = parse({ ...base, quantity: "" });
    assert.equal(result.success, false);
  });

  it("rejects a supplier availability on an own-stock listing", () => {
    const result = parse({ ...base, quantity: 2, stockAvailability: "IN_STOCK" });
    assert.equal(result.success, false);
    if (result.success) return;
    assert.ok(result.error.flatten().fieldErrors.stockAvailability);
  });
});

describe("listing validation — supplier stock without an exact quantity", () => {
  it("accepts supplier stock with NO quantity and a valid availability", () => {
    const result = parse({ ...base, inventorySource: "SUPPLIER_STOCK", stockAvailability: "IN_STOCK" });
    assert.equal(result.success, true);
    if (!result.success) return;
    assert.equal(result.data.inventorySource, "SUPPLIER_STOCK");
    // Blank/absent quantity stays undefined here; the service stores 0
    // ("exact count unknown") — the schema never invents a number.
    assert.equal(result.data.quantity, undefined);
  });

  it("accepts supplier stock with a known positive quantity", () => {
    const result = parse({
      ...base,
      inventorySource: "SUPPLIER_STOCK",
      stockAvailability: "LIMITED_STOCK",
      quantity: 6,
    });
    assert.equal(result.success, true);
    if (!result.success) return;
    assert.equal(result.data.quantity, 6);
  });

  it("accepts all four availability states", () => {
    for (const stockAvailability of [
      "IN_STOCK",
      "LIMITED_STOCK",
      "AVAILABLE_ON_ORDER",
      "OUT_OF_STOCK",
    ]) {
      const result = parse({ ...base, inventorySource: "SUPPLIER_STOCK", stockAvailability });
      assert.equal(result.success, true, `${stockAvailability} should be accepted`);
    }
  });

  it("requires an availability for supplier stock", () => {
    const result = parse({ ...base, inventorySource: "SUPPLIER_STOCK" });
    assert.equal(result.success, false);
    if (result.success) return;
    assert.match(
      String(result.error.flatten().fieldErrors.stockAvailability?.[0]),
      /current availability/i
    );
  });

  it("rejects an unknown availability value", () => {
    const result = parse({
      ...base,
      inventorySource: "SUPPLIER_STOCK",
      stockAvailability: "SOMETIMES_AVAILABLE",
    });
    assert.equal(result.success, false);
  });
});

describe("listing validation — private supplier fields", () => {
  it("accepts optional supplier name, contact, reference code and purchase price", () => {
    const result = parse({
      ...base,
      inventorySource: "SUPPLIER_STOCK",
      stockAvailability: "AVAILABLE_ON_ORDER",
      supplierName: "Kariobangi Wholesale",
      supplierContact: "+254700000000",
      supplierReferenceCode: "SUP-KBL-0042",
      supplierPurchasePriceCents: 28_500,
    });
    assert.equal(result.success, true);
    if (!result.success) return;
    assert.equal(result.data.supplierName, "Kariobangi Wholesale");
    assert.equal(result.data.supplierPurchasePriceCents, 28_500);
  });

  it("treats blank supplier fields as empty strings the service clears", () => {
    const result = parse({
      ...base,
      inventorySource: "SUPPLIER_STOCK",
      stockAvailability: "IN_STOCK",
      supplierName: "",
      supplierContact: "",
      supplierReferenceCode: "",
    });
    assert.equal(result.success, true);
    if (!result.success) return;
    assert.equal(result.data.supplierName, "");
  });

  it("rejects a negative purchase price", () => {
    const result = parse({
      ...base,
      inventorySource: "SUPPLIER_STOCK",
      stockAvailability: "IN_STOCK",
      supplierPurchasePriceCents: -1,
    });
    assert.equal(result.success, false);
  });
});
