import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { categoryBuyingGuides, comparisonAvailability } from "./category-buying-guide";

const freezer = { id: "a", slug: "freezer-a", title: "Ecomax 169L Chest Freezer", priceCents: 2599900, quantity: 1, status: "ACTIVE" };

describe("category price comparisons", () => {
  it("uses current real available listings ordered by actual price", () => {
    const small = { ...freezer, id: "b", slug: "freezer-b", title: "60L freezer", priceCents: 1799900 };
    const items = [freezer, small,
      { ...freezer, id: "demo", slug: "seed-example" },
      { ...freezer, id: "sold", status: "SOLD" },
      { ...freezer, id: "unavailable", quantity: 0 },
      { ...freezer, id: "invalid-price", priceCents: 0 },
      { ...freezer, id: "fridge", title: "Refrigerator" }];
    const guides = categoryBuyingGuides("home-appliances", items);
    assert.deepEqual(guides.map((g) => g.id), ["freezer"]);
    assert.deepEqual(guides[0]?.items.map((p) => p.id), ["b", "a"]);
    assert.equal(items[0], freezer);
  });
  it("groups microwaves and freezers separately and retains drill guides", () => {
    const drill = { ...freezer, id: "drill", title: "Cordless Drill Set" };
    const microwave = { ...freezer, id: "mika", title: "MIKA 28L 4-in-1 Microwave Oven" };
    const guides = categoryBuyingGuides("home-appliances", [freezer, microwave, drill]);
    assert.deepEqual(guides.map((g) => [g.id, g.items.map((p) => p.id)]), [
      ["microwave", ["mika"]], ["freezer", ["a"]],
    ]);
    assert.deepEqual(categoryBuyingGuides("electronics", [freezer, drill])[0]?.items, [drill]);
    assert.deepEqual(categoryBuyingGuides("fashion", [freezer, drill]), []);
    assert.deepEqual(categoryBuyingGuides("home-appliances", []), []);
  });
  it("includes available-on-order TCL TVs with truthful supplier availability", () => {
    const tv = { ...freezer, id: "tv", title: "TCL 32″ Smart" };
    const preorder = { ...tv, id: "preorder", title: "TCL 43 Inch 4K UHD Smart TV", inventorySource: "SUPPLIER_STOCK", stockAvailability: "AVAILABLE_ON_ORDER" as const, quantity: 0 };
    const supplier = { ...tv, id: "supplier", quantity: 0, inventorySource: "SUPPLIER_STOCK", stockAvailability: "LIMITED_STOCK" as const };
    const unavailable = { ...preorder, id: "unavailable", stockAvailability: "OUT_OF_STOCK" as const };
    const fridge = { ...tv, id: "fridge", title: "TCL Smart Refrigerator" };
    const items = categoryBuyingGuides("electronics", [tv, preorder, supplier, unavailable, fridge])[0]?.items;
    assert.deepEqual(items?.map((p) => p.id), ["preorder", "supplier", "tv"]);
    assert.equal(comparisonAvailability(preorder), "Available on order");
    assert.equal(comparisonAvailability(supplier), "Limited stock");
    assert.equal(comparisonAvailability(tv), "In stock");
    assert.equal(comparisonAvailability(unavailable), "Out of stock");
  });
  it("keeps each comparison small and bounded", () => {
    assert.equal(categoryBuyingGuides("home-appliances", Array.from({ length: 10 }, (_, index) => ({ ...freezer, id: String(index) })))[0]?.items.length, 6);
  });
});
