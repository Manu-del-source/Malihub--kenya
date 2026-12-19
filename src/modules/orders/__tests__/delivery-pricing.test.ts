import assert from "node:assert/strict";
import { afterEach, before, describe, it, mock } from "node:test";

mock.module("server-only", { namedExports: {} });
let pricing: typeof import("../delivery-pricing");
const original = process.env.MALIHUB_DELIVERY_COUNTY_RATES_JSON;

describe("public delivery estimates", () => {
  before(async () => {
    pricing = await import("../delivery-pricing");
  });

  afterEach(() => {
    if (original === undefined) delete process.env.MALIHUB_DELIVERY_COUNTY_RATES_JSON;
    else process.env.MALIHUB_DELIVERY_COUNTY_RATES_JSON = original;
  });

  it("distinguishes separately arranged delivery from unavailable rates", () => {
    delete process.env.MALIHUB_DELIVERY_COUNTY_RATES_JSON;
    assert.equal(pricing.publicDeliveryRates(), null);
    for (const raw of ["{", "null", "[]", "{}"]) {
      process.env.MALIHUB_DELIVERY_COUNTY_RATES_JSON = raw;
      assert.deepEqual(pricing.publicDeliveryRates(), []);
      assert.throws(() => pricing.estimateCountyDelivery("Nairobi"));
    }
  });

  it("only displays valid county quotes and matches checkout including explicit zero", () => {
    process.env.MALIHUB_DELIVERY_COUNTY_RATES_JSON = JSON.stringify({
      Nairobi: 25000, Kericho: 0, Nakuru: -2, Bomet: "400", Kisumu: 0.5,
      Invalid: 123, Kiambu: Number.MAX_SAFE_INTEGER + 1,
    });
    assert.deepEqual(pricing.publicDeliveryRates(), [
      pricing.estimateCountyDelivery("kericho"), pricing.estimateCountyDelivery("Nairobi"),
    ]);
    for (const county of ["Nakuru", "Bomet", "Kisumu", "Invalid", "Kiambu", "Mombasa"]) {
      assert.throws(() => pricing.estimateCountyDelivery(county));
    }
  });
});
