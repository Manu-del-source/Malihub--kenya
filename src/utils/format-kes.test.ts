import assert from "node:assert/strict";
import test from "node:test";
import { formatKes } from "./index";

test("storefront prices match when a browser falls back from Kenyan English", (t) => {
  const serverPrice = formatKes(649_900);
  const NumberFormat = Intl.NumberFormat;
  t.mock.method(Intl, "NumberFormat", function (locale: string, options: Intl.NumberFormatOptions) {
    return new NumberFormat(locale === "en-KE" ? "en-US" : locale, options);
  });

  assert.equal(formatKes(649_900), serverPrice);
  assert.equal(serverPrice, "KSh\u00a06,499");
});

test("whole-shilling display preserves grouping, sign and half-away-from-zero rounding", () => {
  assert.equal(formatKes(0), "KSh\u00a00");
  assert.equal(formatKes(99_949), "KSh\u00a0999");
  assert.equal(formatKes(99_950), "KSh\u00a01,000");
  assert.equal(formatKes(-99_950), "-KSh\u00a01,000");
  assert.equal(formatKes(123_456_789), "KSh\u00a01,234,568");
});
