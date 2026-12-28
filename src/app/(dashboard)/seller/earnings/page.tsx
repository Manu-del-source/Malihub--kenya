import { isSupplierPayoutHoldActive } from "@/lib/dropshipping/return-state-machine";
import { notFound } from "next/navigation";
import { requireSellerAccess } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { formatKsh as money } from "@/lib/revenue/format";
import { Container } from "@/components/ui/container";
import { SettlementForm } from "@/components/settlements/form";
import { closesAt, maskedTail } from "@/services/seller-settlement";
import { submitDestination } from "./actions";

export const dynamic = "force-dynamic";
export default async function Earnings() {
  const { user } = await requireSellerAccess();
  const seller = await prisma.seller.findUnique({
    where: { userId: user.id },
    select: {
      verificationStatus: true,
      payoutAccounts: {
        where: { provider: "MANUAL", status: { in: ["ACTIVE", "PENDING_VERIFICATION"] } },
        select: { id: true, accountType: true, providerMetadata: true, status: true },
      },
      settlements: {
        where: { eligibleAt: { not: null }, status: { in: ["ELIGIBLE", "SETTLED"] } },
        orderBy: { eligibleAt: "desc" },
        select: {
          id: true,
          eligibleAt: true,
          grossAmountCents: true,
          commissionAmountCents: true,
          refundAmountCents: true,
          netAmountCents: true,
          status: true,
          settledAt: true,
          order: {
            select: {
              orderNumber: true,
              status: true,
              protectionCase: { select: { status: true } },
              supplierReturns: { select: { status: true } },
              refunds: { select: { status: true, amountCents: true } },
            },
          },
          payouts: { where: { provider: "MANUAL", status: "COMPLETED" }, select: { providerPayoutId: true } },
        },
      },
    },
  });
  if (!seller) notFound();
  const weeks = new Map<number, typeof seller.settlements>();
  for (const s of seller.settlements) {
    if (!s.eligibleAt) continue;
    const key = closesAt(s.eligibleAt).getTime();
    const list = weeks.get(key) ?? [];
    list.push(s);
    weeks.set(key, list);
  }
  function needsReview(s: NonNullable<typeof seller>["settlements"][number]) {
    const o = s.order;
    return (
      o.status !== "COMPLETED" ||
      o.protectionCase?.status === "RESOLVED_BUYER" ||
      isSupplierPayoutHoldActive({ protectionCaseStatus: o.protectionCase?.status }) ||
      o.supplierReturns.some((r) => isSupplierPayoutHoldActive({ returnStatus: r.status })) ||
      o.refunds.some(
        (r) => r.status === "FAILED" || isSupplierPayoutHoldActive({ refundStatus: r.status })
      ) ||
      o.refunds.filter((r) => r.status === "COMPLETED").reduce((sum, r) => sum + r.amountCents, 0) !==
        s.refundAmountCents
    );
  }
  const day = (date: number | Date) =>
    new Intl.DateTimeFormat("en-KE", { timeZone: "Africa/Nairobi", dateStyle: "medium" }).format(date);
  return (
    <Container className="space-y-6 py-8 pb-28">
      <h1 className="text-2xl font-semibold">Seller earnings</h1>
      <section className="glass space-y-3 rounded-2xl p-5">
        <h2 className="font-semibold">Payout destination</h2>
        {seller.payoutAccounts.map((a) => (
          <p key={a.id}>
            {a.accountType} •••• {maskedTail(a.providerMetadata)} ·{" "}
            {a.status === "ACTIVE" ? "Verified" : "Awaiting verification"}
          </p>
        ))}
        {process.env.MALIHUB_MANUAL_SETTLEMENTS === "true" &&
        seller.verificationStatus === "VERIFIED" &&
        !seller.payoutAccounts.some((a) => a.status === "PENDING_VERIFICATION") ? (
          <>
            <p className="text-sm">
              MaliHub verifies the full destination separately before activating a change. Never share a PIN
              or OTP.
            </p>
            <SettlementForm submit={submitDestination} label="Request verification">
              <select name="kind" className="rounded-lg border bg-background p-2" aria-label="Payment method">
                <option value="MPESA">M-Pesa</option>
                <option value="BANK">Bank</option>
              </select>
              <label>
                Last four digits only{" "}
                <input
                  name="tail"
                  required
                  pattern="[0-9]{4}"
                  maxLength={4}
                  inputMode="numeric"
                  className="w-20 rounded-lg border bg-background p-2"
                />
              </label>
            </SettlementForm>
          </>
        ) : (
          !seller.payoutAccounts.length && <p>Destination registration is currently unavailable.</p>
        )}
      </section>
      <h2 className="text-xl font-semibold">Weekly statements</h2>
      <p className="text-sm text-muted-foreground">
        Reviewed merchandise sales close Sunday at 23:59 EAT. Tuesday is the manual payment target, subject to
        cleared funds and dispute checks. Delivery is handled separately. A review may change after a refund.
      </p>
      {!weeks.size && <p>No approved settlements yet.</p>}
      {[...weeks].map(([end, lines]) => (
        <section key={end} className="glass space-y-3 rounded-2xl p-5">
          <h3 className="font-semibold">
            Week ending {day(end - 1)} · {end > Date.now() ? "Open" : "Closed"}
          </h3>
          {lines.map((s) => (
            <div key={s.id} className="border-t border-border pt-3 text-sm">
              <div className="flex flex-wrap justify-between gap-2">
                <b>{s.order.orderNumber}</b>
                <span>
                  {s.settledAt && s.status === "SETTLED"
                    ? "Paid " + day(s.settledAt)
                    : "Awaiting payment checks"}
                </span>
              </div>
              {needsReview(s) && <p>Under review · Figures below reflect the last approval.</p>}
              <p>
                Goods {money(s.grossAmountCents)} · Refunds {money(s.refundAmountCents)} · Commission{" "}
                {money(s.commissionAmountCents)} · Net {money(s.netAmountCents)}
              </p>
              {s.payouts.map((p) => (
                <p className="break-all" key={p.providerPayoutId}>
                  Payment reference {p.providerPayoutId?.replace(/^manual:/, "")}
                </p>
              ))}
            </div>
          ))}
          <p className="font-semibold">
            Approved net {money(lines.reduce((t, s) => t + s.netAmountCents, 0))} · Paid{" "}
            {money(lines.reduce((t, s) => t + (s.status === "SETTLED" ? s.netAmountCents : 0), 0))}
          </p>
        </section>
      ))}
    </Container>
  );
}
