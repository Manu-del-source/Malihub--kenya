import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { productMetadata, productStructuredData, serializeJsonLd } from "./product";
import { hasCatalogFilters, populatedCategorySlugs } from "./catalog";

const baseUrl = "https://www.malihubke.online";
const product = {
  slug: "ecomax-169l-freezer", title: "Ecomax 169L chest freezer",
  description: "A chest freezer with a 169 litre capacity.", brand: "Ecomax",
  status: "ACTIVE", priceCents: 2999900, quantity: 2, condition: "NEW",
  county: "Uasin Gishu", images: [{ url: "https://images.example/freezer.jpg" }],
  category: { name: "Home appliances", slug: "home-appliances" },
};

describe("product SEO", () => {
  it("uses the slug-based canonical and actual product metadata", () => {
    const metadata = productMetadata(product, true);
    assert.equal(metadata.alternates?.canonical, "/products/ecomax-169l-freezer");
    assert.match(metadata.description!, /29,999/);
    assert.match(metadata.description!, /Uasin Gishu, Kenya/);
    assert.ok(metadata.description!.length <= 160);
  });
  it("never emits indexable metadata or product markup for demo, private or inactive listings", () => {
    for (const [item, visible] of [
      [{ ...product, slug: "seed-test" }, true],
      [{ ...product, status: "SOLD" }, true],
      [{ ...product, status: "DRAFT" }, true],
      [product, false],
    ] as const) {
      assert.deepEqual(productMetadata(item, visible).robots, { index: false, follow: false });
      assert.equal(productStructuredData(item, visible, baseUrl), null);
    }
  });
  it("uses real KES price, stock and condition, without fabricated ratings", () => {
    const data = productStructuredData(product, true, baseUrl)!;
    const item = data["@graph"][0]!;
    assert.equal(item.offers?.price, "29999.00");
    assert.equal(item.offers?.priceCurrency, "KES");
    assert.equal(item.offers?.availability, "https://schema.org/InStock");
    assert.equal(item.offers?.itemCondition, "https://schema.org/NewCondition");
    assert.equal(item.offers?.url, baseUrl + "/products/ecomax-169l-freezer");
    assert.equal("aggregateRating" in item, false);
    assert.equal(productStructuredData({ ...product, quantity: 0, condition: "GOOD" }, true, baseUrl)!["@graph"][0]!.offers?.availability, "https://schema.org/OutOfStock");
  });
  it("aligns supplier offer markup with merchant feed without exposing confirmation timestamps", () => {
    const supplier = { ...product, inventorySource: "SUPPLIER_STOCK", stockAvailability: "IN_STOCK", quantity: 0 };
    const fresh = productStructuredData({ ...supplier, stockConfirmedAt: new Date() }, true, baseUrl)!;
    const stale = productStructuredData({ ...supplier, stockConfirmedAt: new Date(Date.now() - 49 * 3600000) }, true, baseUrl)!;
    const onOrder = productStructuredData({ ...supplier, stockAvailability: "AVAILABLE_ON_ORDER", stockConfirmedAt: new Date() }, true, baseUrl)!;
    assert.equal(fresh["@graph"][0].offers.availability, "https://schema.org/InStock");
    assert.equal(stale["@graph"][0].offers.availability, "https://schema.org/OutOfStock");
    assert.equal(onOrder["@graph"][0].offers.availability, "https://schema.org/OutOfStock");
    assert.doesNotMatch(JSON.stringify(fresh), /stockConfirmedAt/);
  });
  it("safely embeds seller-controlled JSON-LD", () => {
    const value = { description: "</script><script>alert(1)</script>" };
    const serialized = serializeJsonLd(value);
    assert.ok(!serialized.includes("<"));
    assert.deepEqual(JSON.parse(serialized), value);
  });
});

describe("catalog indexing", () => {
  it("excludes meaningful filters but ignores tracking parameters", () => {
    assert.equal(hasCatalogFilters({ category: "electronics" }), true);
    assert.equal(hasCatalogFilters({ minPrice: "0" }), true);
    assert.equal(hasCatalogFilters({ utm_source: "email" }), false);
  });
  it("includes populated descendants and ancestors, but excludes empty siblings", () => {
    const categories = [
      { id: "parent", slug: "home", parentId: null },
      { id: "leaf", slug: "freezers", parentId: "parent" },
      { id: "empty", slug: "microwaves", parentId: "parent" },
    ];
    assert.deepEqual(populatedCategorySlugs(categories, ["leaf"]), ["home", "freezers"]);
    assert.deepEqual(populatedCategorySlugs(categories, []), []);
  });
});
