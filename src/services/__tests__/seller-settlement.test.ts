import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { it } from "node:test";
import { PrismaClient } from "@prisma/client";
import {
  administer,
  closesAt,
  maskedTail,
  quote,
  requestDestination,
  reviewSelect,
} from "@/services/seller-settlement";

it("closes at Monday midnight EAT including the final Sunday millisecond", () => {
  assert.equal(closesAt(new Date("2026-12-27T20:59:59.999Z")).toISOString(), "2026-12-27T21:00:00.000Z");
  assert.equal(closesAt(new Date("2026-12-27T21:00:00Z")).toISOString(), "2027-01-03T21:00:00.000Z");
});
it("never renders unvalidated payout details", () => {
  assert.equal(maskedTail({ tail: "0123" }), "0123");
  assert.equal(maskedTail({ tail: "0712345678" }), "????");
  assert.equal(maskedTail(null), "????");
});
it("rejects invalid amounts and unconfirmed actions before touching storage", async () => {
  const db = {} as PrismaClient;
  for (const input of [
    { action: "rate", bps: "10001", confirmed: "on" },
    { action: "rate", bps: "1000" },
    { action: "approve", expected: "0" },
  ]) {
    await assert.rejects(administer(db, randomUUID(), input), /Check the fields/);
  }
  await assert.rejects(
    requestDestination(db, randomUUID(), { kind: "MPESA", tail: "0712345678" }),
    /four digits/
  );
});

// Explicit opt-in only. Use an empty, disposable local database. Leaves synthetic fixtures behind.
const url = process.env.MALIHUB_SETTLEMENT_TEST_URL;
it(
  "Postgres: review, hold, reserve once, reverse partial commission and record a unique manual transfer",
  { skip: !url },
  async () => {
    assert.ok(
      url &&
        /^postgresql:\/\/[a-zA-Z0-9_]+(?::[a-zA-Z0-9_-]+)?@127\.0\.0\.1:\d+\/malihub_settlement_test$/.test(
          url
        )
    );
    const db = new PrismaClient({ datasourceUrl: url });
    try {
      assert.equal(await db.user.count(), 0);
      assert.equal(await db.commissionRule.count(), 0);
      const admin = randomUUID(),
        buyer = randomUUID(),
        owner = randomUUID(),
        second = randomUUID();
      for (const id of [admin, buyer, owner, second]) {
        await db.user.create({
          data: {
            id,
            email: id + "@example.invalid",
            role: id === admin || id === second ? "ADMIN" : id === buyer ? "BUYER" : "SELLER",
          },
        });
      }
      const seller = await db.seller.create({
        data: {
          userId: owner,
          slug: "demo",
          businessName: "Sample",
          county: "Nairobi",
          verificationStatus: "VERIFIED",
        },
      });
      const category = await db.category.create({ data: { name: "Demo", slug: "demo" } });
      const product = await db.product.create({
        data: {
          sellerId: seller.id,
          ownerId: owner,
          title: "Sample",
          description: "Test",
          slug: "sample",
          priceCents: 300000,
          condition: "NEW",
          county: "Nairobi",
          categoryId: category.id,
        },
      });
      async function createOrder(paidAt: Date) {
        return db.order.create({
          data: {
            sellerId: seller.id,
            buyerId: buyer,
            status: "COMPLETED",
            orderNumber: randomUUID(),
            deliveredAt: new Date(),
            subtotalCents: 300000,
            totalCents: 325000,
            deliveryFeeCents: 25000,
            items: {
              create: { productId: product.id, unitPriceCents: 300000, totalCents: 300000, quantity: 1 },
            },
            payments: {
              create: {
                provider: "PAYSTACK",
                method: "MOBILE_MONEY",
                status: "SUCCESS",
                paidAt,
                providerTransactionId: randomUUID(),
                customerReference: randomUUID(),
                amountCents: 325000,
              },
            },
          },
          select: reviewSelect,
        });
      }
      const run = (action: string, args: object = {}, actor = admin) =>
        administer(db, actor, { action, confirmed: "on", ...args });
      const old = await createOrder(new Date("2025-01-01"));
      await assert.rejects(run("rate", { bps: "1000" }, buyer), /Administrator/);
      await run("rate", { bps: "1000" });
      await requestDestination(db, owner, { kind: "BANK", tail: "1234", sellerId: randomUUID() });
      const a = await db.sellerPayoutAccount.findFirstOrThrow();
      assert.equal(a.sellerId, seller.id);
      const accountId = a.id;
      await assert.rejects(
        run("approve", { accountId, orderId: old.id, expected: "270000" }),
        /No commission/
      );
      const o = await createOrder(new Date());
      const data = { orderId: o.id, accountId, expected: "270000" };
      await assert.rejects(run("approve", data), /destination/);
      await run("activate", { accountId });
      await assert.rejects(run("approve", { ...data, expected: "300000" }), /Amount/);
      await run("rate", { bps: "850" });
      await run("approve", data);
      const s = await db.settlement.findUniqueOrThrow({ where: { orderId: o.id } });
      assert.equal(s.netAmountCents, 270000);
      assert.equal(s.commissionAmountCents, 30000);
      const reserve = { ...data, settlementId: s.id };
      await assert.rejects(run("reserve", reserve), /Statement open/);
      const close = () =>
        db.settlement.update({
          where: { id: s.id },
          data: { eligibleAt: new Date(Date.now() - 8 * 86400000) },
        });
      await close();
      await db.buyerProtectionCase.create({
        data: { orderId: o.id, buyerId: buyer, reason: "DAMAGED_ITEM", description: "Test" },
      });
      await assert.rejects(run("reserve", reserve), /dispute/);
      await db.buyerProtectionCase.update({ where: { orderId: o.id }, data: { status: "RESOLVED_SELLER" } });
      const attempts = await Promise.allSettled([run("reserve", reserve), run("reserve", reserve)]);
      assert.equal(attempts.filter((r) => r.status === "fulfilled").length, 1);
      const p = await db.payout.findFirstOrThrow();
      const record = { ...data, payoutId: p.id, reference: "SAMPLE123" };
      await assert.rejects(run("record", record, second), /reserving/);
      const refund = await db.refund.create({
        data: {
          paymentId: s.paymentId,
          orderId: o.id,
          amountCents: 100000,
          initiatedByUserId: admin,
          provider: "PAYSTACK",
          idempotencyKey: randomUUID(),
        },
      });
      await assert.rejects(run("record", record), /refund/);
      await run("cancel", { orderId: o.id, payoutId: p.id });
      await db.refund.update({ where: { id: refund.id }, data: { status: "COMPLETED" } });
      await assert.rejects(run("reserve", reserve), /Amount/);
      const adjusted = { ...reserve, expected: "180000" };
      await run("approve", adjusted);
      await close();
      await run("reserve", adjusted);
      const next = await db.payout.findFirstOrThrow({ where: { status: "PROCESSING" } });
      const finish = { ...record, expected: "180000", payoutId: next.id };
      await run("record", finish);
      await assert.rejects(run("record", finish));
      assert.equal(await db.payout.count({ where: { status: "COMPLETED" } }), 1);
      assert.equal(await db.auditLog.count({ where: { action: "settlement.recorded" } }), 1);
      const settled = await db.settlement.findUniqueOrThrow({ where: { id: s.id } });
      assert.equal(settled.status, "SETTLED");
      assert.equal(settled.commissionAmountCents, 20000);
      const other = await createOrder(new Date());
      const fields = { orderId: other.id, accountId, expected: "274500" };
      await run("approve", fields);
      const otherRow = await db.settlement.update({
        where: { orderId: other.id },
        data: { eligibleAt: new Date(Date.now() - 8 * 86400000) },
      });
      await run("reserve", { ...fields, settlementId: otherRow.id });
      const otherClaim = await db.payout.findFirstOrThrow({ where: { settlementId: otherRow.id } });
      await assert.rejects(run("record", { ...fields, payoutId: otherClaim.id, reference: "sample123" }), {
        code: "P2002",
      });
      assert.equal(
        (await db.settlement.findUniqueOrThrow({ where: { id: otherRow.id } })).status,
        "ELIGIBLE"
      );
      const rules = await db.commissionRule.findMany();
      assert.throws(
        () => quote({ ...other, payments: [...other.payments, ...other.payments] }, rules, new Date()),
        /Reconcile/
      );
      assert.throws(
        () => quote({ ...other, inspectionEndsAt: new Date(Date.now() + 100000) }, rules, new Date()),
        /Inspection/
      );
      assert.throws(
        () => quote({ ...other, supplierReturns: [{ status: "REQUESTED" }] }, rules, new Date()),
        /dispute/
      );
    } finally {
      await db.$disconnect();
    }
  }
);
