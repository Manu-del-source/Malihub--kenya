import { test } from "node:test";
import assert from "node:assert/strict";
import { storefrontSlug } from "./storefront-slug";
import { isDemoListing } from "./demo-listings";

test("storefront slugs use the shop name, stable opaque seller ID, and safe URL characters", () => {
  const id = "11111111-2222-4333-8444-555555555555";
  assert.equal(storefrontSlug("  Trendora Kenya  ", id), `trendora-kenya--${id}`);
  assert.equal(storefrontSlug("Éléments / Home?", id), `elements-home--${id}`);
  assert.equal(storefrontSlug("?!", id), `shop--${id}`);
});
test("recognises seed listings including the legacy spaced form, not genuine product slugs", () => {
  assert.equal(isDemoListing("seed-microwave-20l"), true);
  assert.equal(isDemoListing("Seed Tecno Camon 30"), true);
  assert.equal(isDemoListing("seedling-pot"), false);
  assert.equal(isDemoListing("lac-drill"), false);
});
