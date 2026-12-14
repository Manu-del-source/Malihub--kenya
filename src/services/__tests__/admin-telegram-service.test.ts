import assert from "node:assert/strict";
import { before, describe, it, mock } from "node:test";

mock.module("server-only", { namedExports: {} });
const claims: unknown[][] = [];
const writes: unknown[][] = [];
let nextRow: Record<string, unknown> | null = null;
mock.module("@/lib/prisma", { namedExports: { prisma: {
  $queryRaw: async (...args: unknown[]) => { claims.push(args); const row = nextRow; nextRow = null; return row ? [row] : []; },
  $executeRaw: async (...args: unknown[]) => { writes.push(args); return 1; },
} } });

let service: typeof import("../admin-telegram-service");
before(async () => { service = await import("../admin-telegram-service"); });

const token = "123456789:FAKE_token_for_tests_only_12345";
const chatId = "123456789";
const config = { token, chatId };
const base = { targetId: "00000000-0000-0000-0000-000000000001", orderNumber: "MH-EXAMPLE", amountCents: 155050, currency: "KES" };

describe("admin Telegram alerts", () => {
  it("requires explicit private-chat configuration and rejects group IDs and injected token paths", () => {
    assert.deepEqual(service.telegramConfig({ TELEGRAM_BOT_TOKEN: token, TELEGRAM_ADMIN_CHAT_ID: chatId }), config);
    assert.equal(service.telegramConfig({ TELEGRAM_BOT_TOKEN: token, TELEGRAM_ADMIN_CHAT_ID: "-100123" }), null);
    assert.equal(service.telegramConfig({ TELEGRAM_BOT_TOKEN: token + "/getUpdates", TELEGRAM_ADMIN_CHAT_ID: chatId }), null);
    assert.equal(service.telegramConfig({}), null);
  });
  it("distinguishes unpaid order placement from verified payment and preserves cents", () => {
    const order = service.alertContent({ ...base, kind: "ORDER_PLACED" });
    const paid = service.alertContent({ ...base, kind: "PAYMENT_VERIFIED" });
    assert.match(order.text, /Awaiting payment/);
    assert.match(paid.text, /Paystack payment verified/);
    assert.match(paid.text, /1,550.50/);
    assert.equal(order.path, "/admin/orders/" + base.targetId);
  });
  it("uses no customer name, phone, email or message for registration or support", () => {
    const registration = service.alertContent({ ...base, kind: "REGISTRATION" });
    const support = service.alertContent({ ...base, kind: "SUPPORT_REQUESTED" });
    assert.doesNotMatch(registration.text + support.text, /MH-EXAMPLE|1,550/);
  });
  it("sends to only the fixed Telegram API, with an explicit admin chat and no automatic redirects", async () => {
    const request: typeof fetch = async (input, options) => {
      assert.equal(input, "https://api.telegram.org/bot" + token + "/sendMessage");
      assert.equal(options?.redirect, "error");
      assert.deepEqual(JSON.parse(String(options?.body)), { chat_id: chatId, text: "Hello\n\nhttps://www.malihubke.online/admin/users", link_preview_options: { is_disabled: true }, protect_content: true });
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    };
    assert.deepEqual(await service.deliverTelegramAlert(config, "Hello", "/admin/users", request), { ok: true });
  });
  it("honors rate limit delay and sanitizes errors even when a provider echoes sensitive material", async () => {
    const request: typeof fetch = async () => new Response(JSON.stringify({ ok: false, description: token, parameters: { retry_after: 90 } }), { status: 429 });
    assert.deepEqual(await service.deliverTelegramAlert(config, "Hello", "/admin/users", request), { ok: false, code: "rate_limited", retryAfterSeconds: 90 });
    const failure: typeof fetch = async () => { throw new Error(token); };
    assert.deepEqual(await service.deliverTelegramAlert(config, "Hello", "/admin/users", failure), { ok: false, code: "network_or_timeout", retryAfterSeconds: 0 });
    assert.equal(service.retryDelaySeconds(1, 90), 90);
    assert.equal(service.retryDelaySeconds(100, 0), 3600);
  });
  it("does not query the database or deliver when the feature is unconfigured", async () => {
    const former = process.env.TELEGRAM_BOT_TOKEN;
    delete process.env.TELEGRAM_BOT_TOKEN;
    try { assert.deepEqual(await service.flushAdminTelegramAlerts(), { sent: 0, failed: 0 }); }
    finally { if (former !== undefined) process.env.TELEGRAM_BOT_TOKEN = former; }
  });
  it("only acknowledges successful Telegram acceptance and leaves failures retryable", async () => {
    const previous = { token: process.env.TELEGRAM_BOT_TOKEN, chat: process.env.TELEGRAM_ADMIN_CHAT_ID };
    process.env.TELEGRAM_BOT_TOKEN = token;
    process.env.TELEGRAM_ADMIN_CHAT_ID = chatId;
    try {
      nextRow = { ...base, id: "order:one", kind: "ORDER_PLACED", attempts: 1 };
      const failed = mock.method(globalThis, "fetch", async () => new Response(JSON.stringify({ ok: false }), { status: 403 }));
      assert.deepEqual(await service.flushAdminTelegramAlerts(), { sent: 0, failed: 1 });
      assert.match(String(writes.at(-1)?.[0]), /last_error/);
      assert.ok(writes.at(-1)?.includes("configuration_or_access"));
      assert.doesNotMatch(String(writes.at(-1)?.[0]), /SET status = 'SENT'/);
      failed.mock.restore();
      nextRow = { ...base, id: "order:one", kind: "ORDER_PLACED", attempts: 2 };
      const successful = mock.method(globalThis, "fetch", async () => new Response(JSON.stringify({ ok: true }), { status: 200 }));
      assert.deepEqual(await service.flushAdminTelegramAlerts(), { sent: 1, failed: 0 });
      assert.match(String(writes.at(-1)?.[0]), /SET status = 'SENT'/);
      assert.ok(writes.at(-1)?.includes(2));
      assert.match(String(claims.at(-1)?.[0]), /FOR UPDATE SKIP LOCKED/);
      successful.mock.restore();
    } finally {
      mock.restoreAll();
      if (previous.token === undefined) delete process.env.TELEGRAM_BOT_TOKEN; else process.env.TELEGRAM_BOT_TOKEN = previous.token;
      if (previous.chat === undefined) delete process.env.TELEGRAM_ADMIN_CHAT_ID; else process.env.TELEGRAM_ADMIN_CHAT_ID = previous.chat;
    }
  });

});
