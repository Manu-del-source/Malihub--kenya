import { before, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

mock.module("next/navigation", { namedExports: { useRouter: () => ({ push() {}, refresh() {} }) } });

let ProductPurchaseActions: typeof import("../product-purchase-actions").ProductPurchaseActions;
before(async () => { ({ ProductPurchaseActions } = await import("../product-purchase-actions")); });

const base = {
  productId: "product-1",
  status: "ACTIVE",
  stock: 3,
  isLoggedIn: true,
  redirectTo: "/products/example",
  chatAction: createElement("button", {}, "Chat with seller"),
  basePriceCents: 150000,
  priceTiers: [],
};

describe("customer purchase actions", () => {
  it("shows both purchase intents and the selected subtotal", () => {
    const html = renderToStaticMarkup(createElement(ProductPurchaseActions, base));
    assert.match(html, /Add to cart/);
    assert.match(html, /Buy now/);
    assert.match(html, /Subtotal/);
    assert.match(html, /1,500/);
    assert.match(html, /Chat with seller/);
  });

  it("does not expose a checkout action for an unavailable or sold listing, even to guests", () => {
    for (const props of [
      { ...base, status: "SOLD", isLoggedIn: false },
      { ...base, stock: 0, isLoggedIn: false },
      { ...base, availability: { label: "Out of stock", purchasable: false, quantityUnknown: true } },
    ]) {
      const html = renderToStaticMarkup(createElement(ProductPurchaseActions, props));
      assert.doesNotMatch(html, /Buy now|Add to cart/);
      assert.match(html, /disabled=""/);
      assert.match(html, /Sold out|Unavailable/);
    }
  });

  it("allows available supplier inventory without inventing an exact quantity", () => {
    const html = renderToStaticMarkup(createElement(ProductPurchaseActions, {
      ...base,
      stock: 0,
      availability: { label: "In stock", purchasable: true, quantityUnknown: true },
    }));
    assert.match(html, /Buy now/);
    assert.match(html, /In stock/);
    assert.doesNotMatch(html, /0 available/);
  });

  it("preserves guest login redirects for both purchase actions", () => {
    const html = renderToStaticMarkup(createElement(ProductPurchaseActions, { ...base, isLoggedIn: false }));
    assert.equal((html.match(/href="\/login\?redirectTo=%2Fproducts%2Fexample"/g) ?? []).length, 2);
    assert.match(html, /Sign in to complete your purchase/);
  });
});
