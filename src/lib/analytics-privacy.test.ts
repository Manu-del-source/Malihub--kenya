import assert from "node:assert/strict";
import { test } from "node:test";
import { analyticsPageGroup } from "./analytics-privacy";

test("public storefront routes are grouped without exposing user-entered text or identifiers", () => {
  assert.equal(analyticsPageGroup("/search?q=person%40example.test"), "/search");
  assert.equal(analyticsPageGroup("/products/private-slug"), "/products");
  assert.equal(analyticsPageGroup("/marketplace/record-123?token=secret"), "/products");
  assert.equal(analyticsPageGroup("/categories/appliances"), "/categories");
  assert.equal(analyticsPageGroup("/sellers/owner-name"), "/sellers");
  assert.equal(analyticsPageGroup("/buyer/cart"), "/buyer/cart");
  assert.equal(analyticsPageGroup("/checkout#secret"), "/checkout");
});

test("private or unrecognised routes are excluded", () => {
  for (const path of ["/admin", "/admin/orders/1", "/buyer/orders/1", "/account", "/messages/123", "/login", "/reset-password?token=secret", "/checkout/payment-result?reference=1", "//example.test", "/unexpected/person", "/products/a/b"]) {
    assert.equal(analyticsPageGroup(path), null, path);
  }
});
