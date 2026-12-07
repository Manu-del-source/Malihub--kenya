import { describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";

mock.module("server-only", { namedExports: {} });
mock.module("@/lib/redis", { namedExports: { getRedis: () => ({}) } });

let mode: "allow" | "reject" | "deny" = "allow";
const calls: { prefix: string; key: string }[] = [];
class FakeLimiter {
  static slidingWindow() { return {}; }
  constructor(private config: { prefix: string; timeout: number }) {
    assert.equal(config.timeout, 0);
  }
  async limit(key: string) {
    calls.push({ prefix: this.config.prefix, key });
    if (mode === "reject") throw new Error("Redis unavailable");
    return { success: mode === "allow", reset: Date.now() + 60_000, remaining: 0, limit: 1 };
  }
}
mock.module("@upstash/ratelimit", { namedExports: { Ratelimit: FakeLimiter } });
mock.module("next/headers", { namedExports: { headers: async () => new Headers({
  "x-vercel-forwarded-for": "192.0.2.1", "x-forwarded-for": "forged",
}) } });

describe("rate-limit coverage", () => {
  it("fails closed on Redis errors for writes; keeps public reads available", async () => {
    const { rateLimit } = await import("../rate-limit");
    mode = "reject";
    assert.equal((await rateLimit.cartMutate("buyer")).success, false);
    assert.equal((await rateLimit.chatSend("buyer")).success, false);
    assert.equal((await rateLimit.paymentInitiate("buyer")).success, false);
    assert.equal((await rateLimit.api("source")).success, true);
    assert.equal((await rateLimit.webhook("source")).success, true);
  });

  it("uses trusted source and masked, normalized account keys for auth", async () => {
    const { authRateLimit } = await import("../auth-rate-limit");
    mode = "allow";
    calls.length = 0;
    assert.equal(await authRateLimit("login", " Person@Example.com "), null);
    const first = calls.slice();
    assert.equal(await authRateLimit("login", "person@example.com"), null);
    assert.equal(first[0]?.key, "192.0.2.1");
    assert.match(first[1]?.key ?? "", /^[a-f0-9]{64}$/);
    assert.deepEqual(calls.slice(2), first);
    mode = "deny";
    assert.match(await authRateLimit("verify-send", "person@example.com") ?? "", /Too many attempts/);
  });

  it("shares the public read bucket and sends Retry-After on denial", async () => {
    const { guardPublicApi, guardPublicSearch } = await import("../public-search-guard");
    const request = new NextRequest("https://malihub.test/api/search", {
      headers: { "x-forwarded-for": "forged" },
    });
    mode = "allow";
    calls.length = 0;
    assert.equal(await guardPublicSearch(request), null);
    assert.deepEqual(calls.map(({ prefix, key }) => [prefix.split(":").at(-1), key]), [
      ["api", "unknown"], ["search", "unknown"],
    ]);
    mode = "deny";
    const denied = await guardPublicApi(request);
    assert.equal(denied?.status, 429);
    assert.ok(Number(denied?.headers.get("Retry-After")) > 0);
  });
});
