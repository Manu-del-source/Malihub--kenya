import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { comparisonListings } from "./category-buying-guide";

const freezer = { id: "a", slug: "freezer-a", title: "Ecomax 169L Chest Freezer", priceCents: 2599900, quantity: 1, status: "ACTIVE" };

describe("category price comparisons", () => {
  it("uses current real in-stock listings ordered by actual price", () => {
    const small = { ...freezer, id: "b", slug: "freezer-b", title: "60L freezer", priceCents: 1799900 };
    const items = [freezer, small,
      { ...freezer, id: "demo", slug: "seed-example" },
      { ...freezer, id: "sold", status: "SOLD" },
      { ...freezer, id: "unavailable", quantity: 0 },
      { ...freezer, id: "fridge", title: "Refrigerator" }];
    assert.deepEqual(comparisonListings("home-appliances", items).map((p) => p.id), ["b", "a"]);
    assert.equal(items[0], freezer);
  });
  it("only displays drill listings for electronics and no guide for unrelated categories", () => {
    const drill = { ...freezer, id: "drill", title: "Cordless Drill Set" };
    assert.deepEqual(comparisonListings("electronics", [freezer, drill]), [drill]);
    assert.deepEqual(comparisonListings("fashion", [freezer, drill]), []);
    assert.deepEqual(comparisonListings("home-appliances", []), []);
  });
  it("keeps a small, bounded comparison", () => {
    assert.equal(comparisonListings("home-appliances", Array.from({ length: 10 }, (_, index) => ({ ...freezer, id: String(index) }))).length, 6);
  });
});
