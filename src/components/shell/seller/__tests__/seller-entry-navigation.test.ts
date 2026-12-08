import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, it } from "node:test";
import { isProtectedPath } from "@/lib/auth/config";

const root = process.cwd();
const account = readFileSync(resolve(root, "src/app/(dashboard)/account/page.tsx"), "utf8");

describe("seller application entry navigation", () => {
  it("opens the authenticated seller application directly from Account without launching a new window", () => {
    assert.match(account, /label: "Sell on MaliHub",[\s\S]*?href: "\/seller\/onboarding"/);
    assert.doesNotMatch(account, /target=|target:\s*"_blank"|window\.open|intent:\/\//);
    assert.ok(isProtectedPath("/seller/onboarding"));
  });

  it("keeps the public Seller Centre available without a forced browser handoff", () => {
    assert.equal(existsSync(resolve(root, "src/app/seller-center/layout.tsx")), false);
    const page = readFileSync(resolve(root, "src/app/seller-center/page.tsx"), "utf8");
    assert.match(page, /\/register\?redirectTo=%2Fseller%2Fonboarding/);
    assert.match(page, /\/login\?redirectTo=%2Fseller%2Fonboarding/);
    assert.doesNotMatch(page, /target="_blank"|window\.open|intent:\/\//);
  });
});
