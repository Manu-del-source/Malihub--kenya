import { randomUUID } from "node:crypto";
import type { Prisma, PrismaClient, CommissionRule } from "@prisma/client";
import { z } from "zod";
import { isAdministratorRole } from "@/lib/auth/types";
import { calculateOrderRevenue } from "@/lib/revenue/calculate";
import { isSupplierPayoutHoldActive } from "@/lib/dropshipping/return-state-machine";

export class SettlementError extends Error {}
function check(value: unknown, message: string): asserts value {
  if (!value) throw new SettlementError(message);
}

// Exclusive end of the statement week, Monday 00:00 EAT.
export function closesAt(eligibleAt: Date) {
  const local = new Date(eligibleAt.getTime() + 3 * 3600000);
  return new Date(
    Date.UTC(
      local.getUTCFullYear(),
      local.getUTCMonth(),
      local.getUTCDate() + 7 - ((local.getUTCDay() + 6) % 7),
      -3
    )
  );
}

export const reviewSelect = {
  id: true,
  orderNumber: true,
  sellerId: true,
  status: true,
  totalCents: true,
  subtotalCents: true,
  deliveryFeeCents: true,
  inspectionEndsAt: true,
  payoutEligibleAt: true,
  deliveredAt: true,
  items: {
    select: {
      id: true,
      quantity: true,
      unitPriceCents: true,
      totalCents: true,
      product: { select: { categoryId: true, sellerId: true } },
    },
  },
  seller: {
    select: {
      businessName: true,
      verificationStatus: true,
      user: { select: { isActive: true, isBanned: true } },
      payoutAccounts: {
        where: { provider: "MANUAL", status: "ACTIVE", isDefault: true },
        select: { id: true, accountType: true, providerMetadata: true, providerAccountId: true },
      },
    },
  },
  payments: {
    where: { status: { in: ["SUCCESS", "REFUNDED"] } },
    select: {
      id: true,
      status: true,
      amountCents: true,
      currency: true,
      provider: true,
      providerTransactionId: true,
      paidAt: true,
    },
  },
  protectionCase: { select: { status: true } },
  refunds: { select: { status: true, amountCents: true, paymentId: true } },
  supplierReturns: { select: { status: true } },
  settlement: {
    include: {
      payouts: {
        where: { status: { not: "CANCELLED" } },
        select: {
          id: true,
          status: true,
          amountCents: true,
          payoutAccountId: true,
          providerPayoutId: true,
          sellerId: true,
          currency: true,
          provider: true,
          metadata: true,
        },
      },
    },
  },
} satisfies Prisma.OrderSelect;

type Review = Prisma.OrderGetPayload<{ select: typeof reviewSelect }>;

export function quote(o: Review, rules: CommissionRule[], now: Date) {
  const payment = o.payments[0];
  check(
    o.status === "COMPLETED" && o.deliveredAt && o.deliveredAt <= now,
    "Delivery and completion required."
  );
  check(
    payment &&
      o.payments.length === 1 &&
      payment.status === "SUCCESS" &&
      payment.paidAt &&
      payment.paidAt <= now &&
      payment.provider === "PAYSTACK" &&
      payment.providerTransactionId &&
      payment.currency === "KES" &&
      payment.amountCents === o.totalCents &&
      o.totalCents > 0,
    "Reconcile payment before proceeding."
  );
  check(
    o.items.length &&
      o.items.every(
        (i) =>
          i.quantity > 0 &&
          i.unitPriceCents >= 0 &&
          i.quantity * i.unitPriceCents === i.totalCents &&
          i.product.sellerId === o.sellerId
      ) &&
      o.items.reduce((a, i) => a + i.totalCents, 0) === o.subtotalCents &&
      o.deliveryFeeCents >= 0 &&
      o.subtotalCents + o.deliveryFeeCents === o.totalCents,
    "Check order totals and seller."
  );
  check(
    !(o.inspectionEndsAt && o.inspectionEndsAt > now) && !(o.payoutEligibleAt && o.payoutEligibleAt > now),
    "Inspection or payout hold is active."
  );
  check(
    !isSupplierPayoutHoldActive({ protectionCaseStatus: o.protectionCase?.status }) &&
      o.protectionCase?.status !== "RESOLVED_BUYER" &&
      !o.supplierReturns.some((r) => isSupplierPayoutHoldActive({ returnStatus: r.status })) &&
      !o.refunds.some(
        (r) =>
          r.paymentId !== payment.id ||
          r.status === "FAILED" ||
          isSupplierPayoutHoldActive({ refundStatus: r.status })
      ),
    "Review dispute, return or refund before paying."
  );
  const completedRefundCents = o.refunds
    .filter((r) => r.status === "COMPLETED")
    .reduce((a, r) => a + r.amountCents, 0);
  check(
    completedRefundCents >= 0 &&
      completedRefundCents <= o.totalCents &&
      o.refunds.every((r) => r.amountCents > 0),
    "Check refund totals."
  );
  for (const rule of rules) {
    check(
      rule.type === "PERCENTAGE"
        ? rule.percentageBps !== null && rule.percentageBps >= 0 && rule.percentageBps <= 10000
        : rule.fixedAmountCents !== null && rule.fixedAmountCents >= 0,
      "Review invalid commission settings."
    );
  }
  const line = calculateOrderRevenue(
    {
      orderId: o.id,
      orderNumber: o.orderNumber,
      sellerId: o.sellerId,
      sellerName: o.seller.businessName,
      status: o.status,
      paidAt: payment.paidAt,
      provider: payment.provider,
      providerTransactionId: payment.providerTransactionId,
      items: o.items.map((i) => ({ ...i, categoryId: i.product.categoryId })),
      deliveryFeeCents: o.deliveryFeeCents,
      completedRefundCents,
      providerFeeCents: null,
    },
    rules
  );
  check(line.commissionConfigured, "No commission rule at payment time. Review separately.");
  check(line.netCommissionCents >= 0 && line.netSellerShareCents > 0, "No positive seller amount due.");
  check(
    o.seller.verificationStatus === "VERIFIED" && o.seller.user.isActive && !o.seller.user.isBanned,
    "Seller verification required."
  );
  const account = o.seller.payoutAccounts[0];
  check(
    account && maskedTail(account.providerMetadata) !== "????" && o.seller.payoutAccounts.length === 1,
    "Verify a manual payout destination."
  );
  const amounts = {
    grossAmountCents: line.merchandiseCents,
    commissionAmountCents: line.netCommissionCents,
    refundAmountCents: line.refundedMerchandiseCents,
    netAmountCents: line.netSellerShareCents,
  };
  return { account, paymentId: payment.id, amounts, rules: line.appliedRules };
}
export function matches(o: Review, q: ReturnType<typeof quote>) {
  const s = o.settlement;
  return (
    s &&
    s.status === "ELIGIBLE" &&
    s.paymentId === q.paymentId &&
    s.sellerId === o.sellerId &&
    s.adjustmentAmountCents === 0 &&
    s.providerFeeCents === 0 &&
    s.grossAmountCents === q.amounts.grossAmountCents &&
    s.commissionAmountCents === q.amounts.commissionAmountCents &&
    s.refundAmountCents === q.amounts.refundAmountCents &&
    s.netAmountCents === q.amounts.netAmountCents
  );
}

export function reservedBy(metadata: Prisma.JsonValue) {
  return metadata && typeof metadata === "object" && !Array.isArray(metadata) ? metadata.reservedBy : null;
}
export function maskedTail(metadata: Prisma.JsonValue) {
  const tail = metadata && typeof metadata === "object" && !Array.isArray(metadata) ? metadata.tail : null;
  return typeof tail === "string" && /^\d{4}$/.test(tail) ? tail : "????";
}

const id = z.string().uuid();
const confirmed = z.literal("on");
const orderFields = {
  orderId: id,
  accountId: id,
  expected: z
    .string()
    .regex(/^[1-9]\d{0,9}$/)
    .transform(Number),
  confirmed,
};
const command = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("rate"),
    bps: z
      .string()
      .regex(/^\d{1,5}$/)
      .transform(Number)
      .pipe(z.number().min(0).max(10000)),
    confirmed,
  }),
  z.object({ action: z.literal("activate"), accountId: id, confirmed }),
  z.object({ action: z.literal("suspend"), accountId: id, confirmed }),
  z.object({ action: z.literal("approve"), ...orderFields }),
  z.object({ action: z.literal("reserve"), ...orderFields, settlementId: id }),
  z.object({
    action: z.literal("record"),
    ...orderFields,
    payoutId: id,
    reference: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9][A-Z0-9_-]{5,63}$/),
  }),
  z.object({ action: z.literal("cancel"), orderId: id, payoutId: id, confirmed }),
]);
type Tx = Prisma.TransactionClient;
async function audit(
  tx: Tx,
  actorId: string,
  action: string,
  targetType: string,
  targetId: string,
  metadata: Prisma.InputJsonObject
) {
  await tx.auditLog.create({
    data: { actorId, action: "settlement." + action, targetType, targetId, metadata },
  });
}
const serial = { isolationLevel: "Serializable" as const, timeout: 15000 };
export async function requestDestination(db: PrismaClient, userId: string, input: unknown) {
  const result = z
    .object({ kind: z.enum(["MPESA", "BANK"]), tail: z.string().regex(/^\d{4}$/) })
    .safeParse(input);
  check(result.success, "Choose a destination and supply only its final four digits.");
  const { kind, tail } = result.data;
  return db.$transaction(async (tx) => {
    const seller = await tx.seller.findUnique({
      where: { userId },
      select: { id: true, verificationStatus: true, user: { select: { isBanned: true, isActive: true } } },
    });
    check(
      seller?.verificationStatus === "VERIFIED" && seller.user.isActive && !seller.user.isBanned,
      "Verified seller required."
    );
    const sellerId = seller.id;
    check(
      !(await tx.sellerPayoutAccount.count({
        where: { sellerId, provider: "MANUAL", status: "PENDING_VERIFICATION" },
      })),
      "A destination is awaiting review."
    );
    const account = await tx.sellerPayoutAccount.create({
      data: {
        sellerId,
        accountType: kind,
        provider: "MANUAL",
        providerAccountId: randomUUID(),
        providerMetadata: { tail },
        status: "PENDING_VERIFICATION",
        isDefault: false,
      },
    });
    await audit(tx, userId, "requested", "account", account.id, { sellerId });
  }, serial);
}

export async function administer(db: PrismaClient, actorId: string, input: unknown) {
  const parsed = command.safeParse(input);
  check(parsed.success, "Check the fields and complete the confirmation.");
  const c = parsed.data;
  return db.$transaction(async (tx) => {
    const actor = await tx.user.findUnique({
      where: { id: actorId },
      select: { role: true, isActive: true, isBanned: true },
    });
    check(actor?.isActive && !actor.isBanned && isAdministratorRole(actor.role), "Administrator required.");
    const now = new Date();
    if (c.action === "rate") {
      const where = {
        scope: "DEFAULT" as const,
        isActive: true,
        OR: [{ effectiveTo: null }, { effectiveTo: { gt: now } }],
      };
      check(
        !(await tx.commissionRule.count({ where: { ...where, effectiveFrom: { gte: now } } })),
        "Review scheduled rates first."
      );
      await tx.commissionRule.updateMany({ where, data: { effectiveTo: now } });
      const rule = await tx.commissionRule.create({
        data: { type: "PERCENTAGE", percentageBps: c.bps, effectiveFrom: now, scope: "DEFAULT" },
      });
      return audit(tx, actorId, "rate", "commission", rule.id, { bps: c.bps });
    }
    if (c.action === "activate" || c.action === "suspend") {
      const a = await tx.sellerPayoutAccount.findUnique({
        where: { id: c.accountId },
        include: { seller: { select: { verificationStatus: true, userId: true } } },
      });
      check(a?.provider === "MANUAL" && a.seller.userId !== actorId, "Independent account review required.");
      const sellerId = a.sellerId;
      if (c.action === "activate") {
        check(
          a.status === "PENDING_VERIFICATION" && a.seller.verificationStatus === "VERIFIED",
          "Account cannot be activated."
        );
        check(
          !(await tx.payout.count({ where: { sellerId, status: { in: ["PENDING", "PROCESSING"] } } })),
          "Reconcile outstanding transfers first."
        );
        await tx.sellerPayoutAccount.updateMany({
          where: { sellerId, provider: "MANUAL", isDefault: true },
          data: { isDefault: false, status: "SUSPENDED" },
        });
        await tx.sellerPayoutAccount.update({
          where: { id: a.id },
          data: { status: "ACTIVE", isDefault: true },
        });
      } else {
        await tx.sellerPayoutAccount.update({
          where: { id: a.id },
          data: { status: "SUSPENDED", isDefault: false },
        });
      }
      return audit(tx, actorId, c.action, "account", a.id, { sellerId });
    }
    const o = await tx.order.findUnique({ where: { id: c.orderId }, select: reviewSelect });
    check(o, "Order not found.");
    const s = o.settlement;
    const payout = s?.payouts[0];
    const sellerId = o.sellerId;
    if (payout && payout.status === "PROCESSING") {
      check(
        reservedBy(payout.metadata) === actorId,
        "Only the reserving administrator can reconcile this payment."
      );
    }
    if (c.action === "cancel") {
      check(
        s?.status === "ELIGIBLE" &&
          s.sellerId === sellerId &&
          payout?.id === c.payoutId &&
          payout.sellerId === sellerId &&
          !payout.providerPayoutId &&
          payout.provider === "MANUAL" &&
          payout.status === "PROCESSING" &&
          s.payouts.length === 1,
        "No matching reservation."
      );
      await tx.payout.update({
        where: { id: payout.id },
        data: { status: "CANCELLED", idempotencyKey: "cancelled:" + payout.id },
      });
      return audit(tx, actorId, "confirmed_unsent", "payout", payout.id, { sellerId, orderId: o.id });
    }
    const q = quote(o, await tx.commissionRule.findMany({ where: { isActive: true } }), now);
    check(
      q.account.id === c.accountId && q.amounts.netAmountCents === c.expected,
      "Amount or destination changed. Reload."
    );
    const details = { sellerId, orderId: o.id, accountId: q.account.id, ...q.amounts };
    if (c.action === "approve") {
      check(
        !payout &&
          (!s ||
            (s.status === "ELIGIBLE" &&
              s.paymentId === q.paymentId &&
              s.sellerId === sellerId &&
              !s.adjustmentAmountCents &&
              !s.providerFeeCents &&
              !matches(o, q))),
        "Already reviewed or requires reconciliation."
      );
      const data = { ...q.amounts, eligibleAt: now, status: "ELIGIBLE" as const };
      const row = s
        ? await tx.settlement.update({ where: { id: s.id }, data })
        : await tx.settlement.create({ data: { ...data, sellerId, orderId: o.id, paymentId: q.paymentId } });
      return audit(tx, actorId, "approved", "settlement", row.id, {
        ...details,
        rules: q.rules,
        reviewedAt: now.toISOString(),
      });
    }
    check(
      s?.eligibleAt && matches(o, q) && closesAt(s.eligibleAt) <= now,
      "Statement open or totals changed. Review first."
    );
    if (c.action === "reserve") {
      check(!payout && s.id === c.settlementId, "Payout already reserved or recorded.");
      const claim = await tx.payout.create({
        data: {
          sellerId,
          settlementId: s.id,
          payoutAccountId: q.account.id,
          provider: "MANUAL",
          status: "PROCESSING",
          amountCents: s.netAmountCents,
          idempotencyKey: "manual:" + s.id,
          metadata: { reservedBy: actorId },
        },
      });
      return audit(tx, actorId, "reserved", "payout", claim.id, details);
    }
    check(
      payout?.status === "PROCESSING" &&
        payout.id === c.payoutId &&
        payout.sellerId === sellerId &&
        payout.currency === "KES" &&
        !payout.providerPayoutId &&
        payout.provider === "MANUAL" &&
        payout.payoutAccountId === q.account.id &&
        payout.amountCents === s.netAmountCents &&
        s.payouts.length === 1,
      "Reservation no longer valid."
    );
    await tx.payout.update({
      where: { id: payout.id },
      data: { status: "COMPLETED", completedAt: now, providerPayoutId: "manual:" + c.reference },
    });
    await tx.settlement.update({ where: { id: s.id }, data: { status: "SETTLED", settledAt: now } });
    await audit(tx, actorId, "recorded", "payout", payout.id, details);
  }, serial);
}
