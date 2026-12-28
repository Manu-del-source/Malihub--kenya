import Link from "next/link";
import { requireAdministrator } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { resolveCommissionRule } from "@/lib/revenue/calculate";
import { formatKsh as money } from "@/lib/revenue/format";
import { Container } from "@/components/ui/container";
import { SettlementForm as Form } from "@/components/settlements/form";
import {
  closesAt,
  maskedTail,
  matches,
  quote,
  reservedBy,
  reviewSelect,
  SettlementError,
} from "@/services/seller-settlement";
import { updateSettlement as submit } from "./actions";

export const dynamic = "force-dynamic";
const panel = "glass space-y-3 rounded-2xl p-5";
const input = "rounded-lg border border-border bg-background p-2";
export default async function Settlements({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const { user } = await requireAdministrator();
  const page = Math.max(1, Math.min(100000, Math.floor(Number((await searchParams).page) || 1)));
  const enabled = process.env.MALIHUB_MANUAL_SETTLEMENTS === "true";
  const now = new Date();
  const [rules, accounts, orders] = await Promise.all([
    prisma.commissionRule.findMany({ where: { isActive: true } }),
    prisma.sellerPayoutAccount.findMany({
      where: { provider: "MANUAL", status: { in: ["ACTIVE", "PENDING_VERIFICATION"] } },
      select: {
        id: true,
        accountType: true,
        providerMetadata: true,
        providerAccountId: true,
        status: true,
        seller: { select: { businessName: true, slug: true } },
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.order.findMany({
      where: { OR: [{ status: "COMPLETED" }, { settlement: { isNot: null } }] },
      select: reviewSelect,
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      skip: (page - 1) * 25,
      take: 26,
    }),
  ]);
  const rule = resolveCommissionRule(rules, "", null, now);
  return (
    <Container className="space-y-6 py-8 pb-28">
      <h1 className="text-2xl font-semibold">Seller settlements</h1>
      <p className="text-sm">
        This page records manual transfers. It cannot send money. Reserve each order before paying and check
        the recipient independently.
      </p>
      {!enabled && (
        <p className="rounded-xl border border-border p-4">
          Read only. Manual settlement changes are disabled.
        </p>
      )}
      <section className={panel}>
        <h2 className="font-semibold">
          Default commission ·{" "}
          {rule
            ? rule.type === "PERCENTAGE"
              ? (rule.percentageBps ?? 0) / 100 + "%"
              : money(rule.fixedAmountCents ?? 0)
            : "Unset"}
        </h2>
        <p className="text-sm text-muted-foreground">
          Applies to merchandise from the time of payment. Seller and category rules take priority. Earlier
          payments keep their original terms.
        </p>
        {enabled && (
          <Form
            submit={submit}
            label="Apply rate"
            fields={{ action: "rate" }}
            confirm="This rate has been agreed and disclosed for future payments."
          >
            <label>
              Basis points (1,000 = 10%){" "}
              <input className={input + " w-24"} name="bps" type="number" min={0} max={10000} required />
            </label>
          </Form>
        )}
      </section>
      <section className={panel}>
        <h2 className="font-semibold">Payout destinations</h2>
        {!accounts.length && <p className="text-sm">No active or pending destinations.</p>}
        {accounts.map((a) => (
          <div key={a.id} className="space-y-3 border-t border-border py-3 text-sm">
            <b>
              {a.seller.businessName} / {a.seller.slug}
            </b>{" "}
            · {a.accountType} •••• {maskedTail(a.providerMetadata)} · {a.status}
            <p className="break-all">Verification file ID {a.providerAccountId}</p>
            {enabled && a.status === "PENDING_VERIFICATION" && (
              <Form
                submit={submit}
                fields={{ action: "activate", accountId: a.id }}
                label="Activate"
                confirm="I verified the full destination and business owner independently and saved the evidence under this file ID. This replaces the current destination."
              />
            )}
            {enabled && (
              <Form
                submit={submit}
                fields={{ action: "suspend", accountId: a.id }}
                label="Suspend"
                confirm="Block this destination."
              />
            )}
          </div>
        ))}
      </section>
      <h2 className="text-xl font-semibold">Order review</h2>
      {!orders.length && <p>No completed orders to review.</p>}
      {orders.slice(0, 25).map((o) => {
        const s = o.settlement;
        const p = s?.payouts[0];
        const owned =
          p?.status === "PROCESSING" && reservedBy(p.metadata) === user.id && p.provider === "MANUAL";
        const end = s?.eligibleAt && closesAt(s.eligibleAt);
        function controls() {
          let q;
          try {
            q = quote(o, rules, now);
          } catch (error) {
            if (error instanceof SettlementError) return <p role="status">On hold · {error.message}</p>;
            throw error;
          }
          if (s?.status === "SETTLED")
            return (
              <p>
                Recorded · {money(s.netAmountCents)}{" "}
                {s.netAmountCents !== q.amounts.netAmountCents && "· Review subsequent adjustment"}
              </p>
            );
          const fields = { orderId: o.id, accountId: q.account.id, expected: q.amounts.netAmountCents };
          const current = matches(o, q);
          if (
            s &&
            (s.status !== "ELIGIBLE" ||
              s.sellerId !== o.sellerId ||
              s.paymentId !== q.paymentId ||
              s.adjustmentAmountCents ||
              s.providerFeeCents)
          ) {
            return <p>Review existing settlement and adjustments separately.</p>;
          }
          return (
            <>
              <p>
                Goods {money(q.amounts.grossAmountCents)} · Refunds {money(q.amounts.refundAmountCents)} ·
                Commission {money(q.amounts.commissionAmountCents)} · <b>Net {money(fields.expected)}</b>
              </p>
              <p className="break-all">
                {q.account.accountType} •••• {maskedTail(q.account.providerMetadata)} · File{" "}
                {q.account.providerAccountId}
              </p>
              {enabled &&
                (p ? (
                  owned &&
                  current &&
                  p.payoutAccountId === q.account.id &&
                  p.amountCents === fields.expected ? (
                    <Form
                      submit={submit}
                      fields={{ ...fields, action: "record", payoutId: p.id }}
                      label="Record payment"
                      confirm="I verified successful payment of this exact amount to this destination against the transaction record."
                    >
                      <label>
                        Transfer reference{" "}
                        <input required name="reference" className={input} minLength={6} maxLength={64} />
                      </label>
                    </Form>
                  ) : (
                    <p>Existing payout requires reconciliation. Do not transfer.</p>
                  )
                ) : !current ? (
                  <Form
                    submit={submit}
                    fields={{ ...fields, action: "approve" }}
                    label="Approve statement line"
                    confirm="I verified cleared funds, delivery, any inspection period, fees, refunds and dispute clearance."
                  />
                ) : s && end && end <= now ? (
                  <Form
                    submit={submit}
                    fields={{ ...fields, action: "reserve", settlementId: s.id }}
                    label="Reserve transfer"
                    confirm="I rechecked the destination, settled funds and previous transfers. No transfer has been sent."
                  />
                ) : (
                  <p>Awaiting weekly close.</p>
                ))}
            </>
          );
        }
        return (
          <article key={o.id} className={panel + " text-sm"}>
            <h3 className="font-semibold">
              <Link className="underline" href={"/admin/orders/" + o.id}>
                {o.orderNumber}
              </Link>{" "}
              · {o.seller.businessName} · {money(o.totalCents)} including delivery
            </h3>
            {end && (
              <p>
                Week ending{" "}
                {new Date(end.getTime() - 1).toLocaleDateString("en-KE", { timeZone: "Africa/Nairobi" })} ·{" "}
                {s?.status}
              </p>
            )}
            {p && (
              <p>
                Payout {p.status} · {money(p.amountCents)} ·{" "}
                {owned
                  ? "Reserved by you. Check for an existing transfer before sending."
                  : "Do not repeat any transfer."}
                {p.provider === "MANUAL" && p.providerPayoutId && (
                  <span className="break-all"> Reference {p.providerPayoutId.replace(/^manual:/, "")}</span>
                )}
              </p>
            )}
            {controls()}
            {enabled && owned && p && (
              <Form
                submit={submit}
                fields={{ action: "cancel", orderId: o.id, payoutId: p.id }}
                label="Release reservation"
                confirm="I confirmed no transfer was sent or is pending."
              />
            )}
          </article>
        );
      })}
      <nav className="flex gap-6">
        {page > 1 && <Link href={"?page=" + (page - 1)}>Previous</Link>}
        {orders.length > 25 && <Link href={"?page=" + (page + 1)}>Next</Link>}
      </nav>
    </Container>
  );
}
