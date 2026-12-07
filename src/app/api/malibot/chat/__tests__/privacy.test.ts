import { afterEach, before, beforeEach, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";

const privateTitle = "private-order-title";
let lookups = 0;
let outbound: string[] = [];
const originalFetch = globalThis.fetch;
mock.module("server-only", { namedExports: {} });
mock.module("@/lib/auth", { namedExports: { getCurrentUser: async () => ({ user: { id: "aabbccdd-0000-4000-8000-000000000001" } }) } });
mock.module("@/lib/rate-limit", { namedExports: { rateLimit: { malibot: async () => ({ success: true }) }, formatRetryAfter: () => "1m" } });
mock.module("@/lib/csrf", { namedExports: { verifySameOrigin: () => null } });
mock.module("@/lib/prisma", { namedExports: { prisma: { order: { findFirst: async () => {
  lookups++;
  return { orderNumber: "MH-ABCDEF12", createdAt: new Date("2026-01-01"), status: "PAID", items: [{ quantity: 1, product: { title: privateTitle } }], payments: [], shipment: null };
} } } } });
let route: typeof import("../route");
const oldKey = process.env.GEMINI_API_KEY;
before(async () => { route = await import("../route"); });
beforeEach(() => {
  lookups = 0;
  outbound = [];
  process.env.GEMINI_API_KEY = "synthetic-test-key";
  globalThis.fetch = async (_url, init) => {
    outbound.push(String(init?.body));
    return Response.json({ candidates: [{ content: { parts: [{ text: "Support answer" }] } }] });
  };
});
afterEach(() => {
  globalThis.fetch = originalFetch;
  if (oldKey === undefined) delete process.env.GEMINI_API_KEY;
  else process.env.GEMINI_API_KEY = oldKey;
});
function request(messages: { role: string; content: string }[]) {
  return new NextRequest("https://malihub.test/api/malibot/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ messages }) });
}
describe("MaliBot privacy boundary", () => {
  it("answers authenticated order lookup locally without Gemini", async () => {
    const r = await route.POST(request([{ role: "user", content: "Track MH-ABCDEF12" }]));
    assert.equal(r.status, 200);
    assert.match((await r.json()).reply, /private-order-title/);
    assert.equal(lookups, 1);
    assert.deepEqual(outbound, []);
  });
  it("never forwards private history and masks common identifiers in general questions", async () => {
    const r = await route.POST(request([{ role: "assistant", content: privateTitle }, { role: "user", content: "Help me from buyer@example.test" }]));
    assert.equal(r.status, 200);
    assert.equal(lookups, 0);
    assert.equal(outbound.length, 1);
    assert.ok(!outbound[0]!.includes(privateTitle));
    assert.ok(!outbound[0]!.includes("buyer@example.test"));
  });
});
