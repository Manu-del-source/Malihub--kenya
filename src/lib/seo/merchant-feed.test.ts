import assert from "node:assert/strict";
import { test } from "node:test";
import { merchantProductWhere, renderMerchantFeed } from "./merchant-feed";

const base = "https://www.malihubke.online";
const product = {
  id: "product-id",
  slug: "real-freezer",
  title: "Freezer & fridge <60L>",
  description: "Real description & specifications",
  priceCents: 1250099,
  quantity: 2,
  inventorySource: "OWN_STOCK" as const,
  stockAvailability: null,
  stockConfirmedAt: null,
  condition: "NEW" as const,
  brand: "Ecomax",
  status: "ACTIVE" as const,
  category: { name: "Appliances", slug: "home-appliances" },
  images: [{ url: "https://example.com/image.jpg?x=1&y=2" }],
};

test("creates a valid Google RSS feed with canonical URL and actual catalogue data", () => {
  const xml = renderMerchantFeed([product], base);
  assert.match(xml, /xmlns:g="http:\/\/base.google.com\/ns\/1.0"/);
  assert.ok(xml.includes("<g:id>product-id</g:id>"));
  assert.ok(xml.includes("<g:title>Freezer &amp; fridge &lt;60L&gt;</g:title>"));
  assert.ok(xml.includes("<g:link>https://www.malihubke.online/products/real-freezer</g:link>"));
  assert.ok(xml.includes("<g:price>12500.99 KES</g:price>"));
  assert.ok(xml.includes("<g:availability>in_stock</g:availability>"));
  assert.ok(xml.includes("x=1&amp;y=2"));
  assert.ok(xml.includes("<g:brand>Ecomax</g:brand>"));
  assert.doesNotMatch(xml, /<g:(shipping|gtin|mpn|identifier_exists)>/);
});

test("excludes demo, inactive, invalid-priced, image-less and non-retail listings", () => {
  const xml = renderMerchantFeed([
    { ...product, slug: "SeEd-example" },
    { ...product, slug: "seed example" },
    { ...product, status: "DRAFT" },
    { ...product, priceCents: 0 },
    { ...product, images: [{ url: "javascript:alert(1)" }] },
    { ...product, category: { name: "Vehicles", slug: "vehicles" } },
  ], base);
  assert.doesNotMatch(xml, /<item>/);
  assert.equal(merchantProductWhere.status, "ACTIVE");
  assert.equal(merchantProductWhere.NOT.length, 2);
  assert.deepEqual(merchantProductWhere.owner, { isActive: true, isBanned: false });
  assert.ok(merchantProductWhere.OR.some((value) => value.seller?.verificationStatus === "VERIFIED"));
});

test("reports active zero-stock and used products truthfully; omits absent brand", () => {
  const xml = renderMerchantFeed([{ ...product, quantity: 0, condition: "GOOD", brand: null }], base);
  assert.ok(xml.includes("<g:availability>out_of_stock</g:availability>"));
  assert.ok(xml.includes("<g:condition>used</g:condition>"));
  assert.doesNotMatch(xml, /<g:brand>/);
});

test("strips invalid XML characters and bounds title and description", () => {
  const xml = renderMerchantFeed([{ ...product, title: "x".repeat(160), description: "a\u0000" + "b".repeat(6000) }], base);
  assert.ok(xml.includes("<g:title>" + "x".repeat(150) + "</g:title>"));
  assert.ok(xml.includes("<g:description>a" + "b".repeat(4999) + "</g:description>"));
});


test("never emits undated preorder or invents stock; fresh unknown-count supplier stock is in stock", () => {
  const now = new Date("2026-12-12T12:00:00Z");
  const supplier = { ...product, inventorySource: "SUPPLIER_STOCK" as const, quantity: 0 };
  const cases = [
    { id: "fresh", stockAvailability: "IN_STOCK" as const, stockConfirmedAt: now, expected: "in_stock" },
    { id: "limited", stockAvailability: "LIMITED_STOCK" as const, stockConfirmedAt: now, expected: "in_stock" },
    { id: "pending", stockAvailability: "IN_STOCK" as const, stockConfirmedAt: null, expected: "out_of_stock" },
    { id: "stale", stockAvailability: "IN_STOCK" as const, stockConfirmedAt: new Date("2026-12-09"), expected: "out_of_stock" },
    { id: "on-order", stockAvailability: "AVAILABLE_ON_ORDER" as const, stockConfirmedAt: now, expected: "out_of_stock" },
  ];
  for (const { expected, ...input } of cases) {
    const xml = renderMerchantFeed([{ ...supplier, ...input }], base, now);
    assert.ok(xml.includes(`<g:availability>${expected}</g:availability>`), input.id);
    assert.doesNotMatch(xml, /preorder|backorder|availability_date|stockConfirmedAt/);
  }
});
