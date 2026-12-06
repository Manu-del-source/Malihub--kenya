"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  Loader2,
  Lock,
  RefreshCw,
  CreditCard,
  Smartphone,
  TriangleAlert,
  XCircle,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { usePaystackPayment, type PaystackPhase } from "@/hooks/use-paystack-payment";
import { PAYMENT_METHODS, paymentAttemptLabel } from "@/lib/payments/checkout-client";
import type { BuyerPaymentSnapshot, BuyerPaymentStatusSnapshot } from "@/lib/payments/payment-snapshot";
import { ORDER_STATUS_LABEL } from "@/lib/order-status";
import { formatKes } from "@/utils";

/**
 * The Paystack collection block for ONE order.
 *
 * Shared by the checkout screen (where it receives an order that was just
 * created) and the buyer's order page (where it receives a PENDING order that
 * already exists). It renders the action button and the explicit state of the
 * payment — awaiting, successful, failed or awaiting a late confirmation —
 * using the real backend statuses, never a guess. It never reports success
 * from the Paystack popup result itself; success requires the server's
 * verification of the transaction.
 *
 * The component owns no business rules: initiation/status calls go through
 * `checkout-client`, and retry simply asks the same order for another attempt
 * (the service enforces the attempt cap and joins an active attempt instead
 * of initializing twice).
 */

const PAYSTACK = PAYMENT_METHODS[0]!;

export type PaystackPaySectionProps = {
  order: { id: string; orderNumber: string; totalCents: number; sellerName?: string | null };
  initialSnapshot?: BuyerPaymentSnapshot | null;
  /** Parent gating (e.g. another order in the same checkout is being paid). */
  disabled?: boolean;
  disabledReason?: string;
  /**
   * Re-read the surrounding Server Component once the payment is confirmed.
   * Used by the order page (so its status badge updates); deliberately OFF in
   * the checkout flow, where a refresh would swap the paid orders for the
   * now-empty-cart state mid-flow.
   */
  refreshOnSuccess?: boolean;
  onPhaseChange?: (phase: PaystackPhase) => void;
  onSnapshot?: (snapshot: BuyerPaymentStatusSnapshot) => void;
};

export function PaystackPaySection({
  order,
  initialSnapshot = null,
  disabled = false,
  disabledReason,
  refreshOnSuccess = false,
  onPhaseChange,
  onSnapshot,
}: PaystackPaySectionProps) {
  const router = useRouter();
  const [channel, setChannel] = useState<"mpesa" | "airtel" | "card">("mpesa");
  const [phone, setPhone] = useState("");
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const payment = usePaystackPayment({ order, initialSnapshot, onPhaseChange, onSnapshot });

  const refreshedRef = useRef(false);
  useEffect(() => {
    if (refreshOnSuccess && payment.phase === "succeeded" && !refreshedRef.current) {
      refreshedRef.current = true;
      router.refresh();
    }
  }, [refreshOnSuccess, payment.phase, router]);

  const snapshot = payment.snapshot;
  const amountCents = snapshot?.payment?.amountCents ?? order.totalCents;
  const reference = snapshot?.payment?.customerReference ?? null;
  const payLocked =
    payment.phase === "initiating" || payment.phase === "awaiting" || payment.phase === "succeeded" || Boolean(snapshot?.awaitingConfirmation);

  function handleSubmit() {
    if (disabled || payment.isBusy || payLocked) return;
    const number = phone.trim();
    if (channel !== "card" && !/^(?:\+?254|0)?[17]\d{8}$/.test(number)) {
      setPhoneError("Enter a valid Kenyan mobile number, e.g. 0712345678.");
      return;
    }
    setPhoneError(null);
    void payment.pay(channel === "card" ? { channel } : { channel, phone: number });
    setPhone("");
  }

  const buttonLabel = (() => {
    if (payment.phase === "initiating") return "Starting payment…";
    if (payment.phase === "awaiting") return "Checking payment…";
    if (payLocked) return "Payment pending";
    if (payment.phase === "failed" || payment.phase === "timed_out") return "Continue payment";
    return `Pay ${formatKes(amountCents)} securely`;
  })();

  return (
    <section
      className="glass rounded-2xl p-5 sm:p-6"
      aria-label={`Paystack payment for order ${order.orderNumber}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <CreditCard className="h-4 w-4 text-primary-400" aria-hidden />
          <h3 className="font-display text-base font-medium">Secure payment</h3>
        </div>
        <Badge variant={payment.phase === "succeeded" ? "primary" : "default"}>
          {paymentAttemptLabel(snapshot)}
        </Badge>
      </div>

      <p className="mt-1 text-xs text-muted-foreground">
        Order <span className="font-mono">{order.orderNumber}</span>
        {order.sellerName ? ` · ${order.sellerName}` : ""} · Powered by {PAYSTACK.label}
      </p>

      {payment.phase !== "succeeded" && <p className="mt-4 text-2xl font-semibold tabular-nums text-foreground">{formatKes(amountCents)}</p>}

      {payment.phase === "succeeded" ? (
        <div className="mt-4 rounded-xl border border-success/40 bg-success/10 p-4">
          <p className="flex items-center gap-2 text-sm font-medium text-success">
            <CheckCircle2 className="h-4 w-4" aria-hidden />
            Payment successful
          </p>
          <p className="mt-1 text-sm text-muted-foreground">Your order has been paid.</p>
          <dl className="mt-3 space-y-1 text-xs text-muted-foreground">
            <div className="flex justify-between gap-4">
              <dt>Order</dt>
              <dd className="font-mono text-foreground">{order.orderNumber}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt>Amount paid</dt>
              <dd className="font-mono tabular-nums text-foreground">{formatKes(amountCents)}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt>Payment method</dt>
              <dd className="text-foreground">{PAYSTACK.label}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt>Order status</dt>
              <dd className="text-foreground">
                {snapshot ? ORDER_STATUS_LABEL[snapshot.order.status] : "Paid"}
              </dd>
            </div>
            {snapshot?.payment?.providerReference && (
              <div className="flex justify-between gap-4">
                <dt>Paystack receipt</dt>
                <dd className="font-mono text-foreground">{snapshot.payment.providerReference}</dd>
              </div>
            )}
          </dl>
          <Button asChild size="sm" className="mt-4">
            <Link href={`/buyer/orders/${order.id}`}>View order</Link>
          </Button>
        </div>
      ) : (
        <>
          {payment.phase === "awaiting" && (
            <div className="mt-4 rounded-xl border border-primary/30 bg-primary/5 p-4">
              <p className="flex items-center gap-2 text-sm font-medium">
                <Loader2 className="h-4 w-4 animate-spin text-primary-400" aria-hidden />
                Awaiting payment
              </p>
              <p className="mt-1 text-sm text-muted-foreground">
                {payment.message ?? "Complete your payment on your phone or in the secure Paystack window."} This page updates
                automatically once Paystack confirms.
              </p>
              {reference && (
                <p className="mt-2 text-xs text-muted-foreground">
                  Reference: <span className="font-mono text-foreground">{reference}</span>
                </p>
              )}
            </div>
          )}

          {(payment.phase === "failed" || payment.phase === "timed_out") && (
            <div
              className={`mt-4 rounded-xl border p-4 ${
                payment.phase === "failed"
                  ? "border-destructive/40 bg-destructive/10"
                  : "border-warning/40 bg-warning/10"
              }`}
              role="status"
            >
              <p className="flex items-center gap-2 text-sm font-medium">
                {payment.phase === "failed" ? (
                  <XCircle className="h-4 w-4 text-destructive" aria-hidden />
                ) : (
                  <TriangleAlert className="h-4 w-4 text-warning" aria-hidden />
                )}
                {payment.phase === "failed" ? "Payment was not completed." : "No confirmation yet"}
              </p>
              <p className="mt-1 text-sm text-muted-foreground">
                {payment.message ??
                  "Check payment status before trying again."}
              </p>
              {reference && (
                <p className="mt-2 text-xs text-muted-foreground">
                  Reference: <span className="font-mono text-foreground">{reference}</span>
                </p>
              )}
              {snapshot && (
                <p className="mt-2 text-xs text-muted-foreground">
                  Attempts used: {snapshot.attempts.used} of {snapshot.attempts.max}
                  {!snapshot.canInitiate ? " — this order cannot start another attempt." : ""}
                </p>
              )}
            </div>
          )}

          {!payLocked && (
            <fieldset className="mt-5 space-y-3" disabled={disabled || payment.isBusy}>
              <legend className="text-sm font-semibold">Choose payment method</legend>
              <div className="grid grid-cols-3 gap-2">
                {([
                  ["mpesa", "M-Pesa"],
                  ["airtel", "Airtel Money"],
                  ["card", "Card"],
                ] as const).map(([value, label]) => (
                  <label key={value} className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border p-3 text-center text-xs font-medium focus-within:ring-2 focus-within:ring-primary ${channel === value ? "border-primary bg-primary/10" : "border-border"}`}>
                    <input type="radio" name={`channel-${order.id}`} value={value} checked={channel === value}
                      onChange={() => { setChannel(value); setPhoneError(null); }} className="sr-only" />
                    {value === "card" ? <CreditCard className="h-5 w-5" aria-hidden /> : <Smartphone className="h-5 w-5" aria-hidden />}
                    {label}
                  </label>
                ))}
              </div>
              {channel !== "card" ? (
                <div>
                  <label htmlFor={`wallet-phone-${order.id}`} className="text-sm font-medium">Mobile money number</label>
                  <input id={`wallet-phone-${order.id}`} type="tel" inputMode="tel" autoComplete="tel"
                    placeholder="0712 345 678" maxLength={14} value={phone}
                    onChange={(event) => { setPhone(event.target.value.replace(/\s/g, "")); setPhoneError(null); }}
                    aria-invalid={!!phoneError}
                    className="mt-1.5 h-11 w-full rounded-xl border border-border bg-background px-3 text-sm text-foreground" />
                  {phoneError && <p role="alert" className="mt-1 text-xs text-destructive">{phoneError}</p>}
                  <p className="mt-2 text-xs text-muted-foreground">A payment request will be sent to this phone. Approve it using your wallet PIN.</p>
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">Continue to Paystack to enter your debit or credit card details securely.</p>
              )}
            </fieldset>
          )}
          <div className="mt-4 flex flex-col gap-2 sm:flex-row">
            <Button
              type="button"
              className="w-full sm:w-auto"
              onClick={handleSubmit}
              disabled={disabled || payment.isBusy || payLocked}
            >
              {payment.isBusy || payment.phase === "initiating" || payment.phase === "awaiting" ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
              ) : null}
              {buttonLabel}
            </Button>
            {payLocked && snapshot?.hostedCheckoutAvailable && !payment.hostedOpen && payment.phase !== "initiating" && (
              <Button type="button" variant="outline" className="w-full sm:w-auto"
                onClick={() => void payment.pay({ channel: "card" })} disabled={disabled || payment.isBusy}>
                Resume secure checkout
              </Button>
            )}
            {(payment.phase === "awaiting" || payment.phase === "timed_out" || payment.phase === "failed") && (
              <Button
                type="button"
                variant="outline"
                className="w-full sm:w-auto"
                onClick={() => void payment.checkNow()}
                disabled={payment.isBusy}
              >
                <RefreshCw className={payment.isBusy ? "h-4 w-4 animate-spin" : "h-4 w-4"} aria-hidden />
                Check status
              </Button>
            )}
          </div>

          {disabled && disabledReason && (
            <p className="mt-2 text-xs text-muted-foreground">{disabledReason}</p>
          )}
        </>
      )}

      <p className="mt-4 flex items-start gap-2 text-xs text-muted-foreground">
        <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
        <span>
          Your wallet PIN or card details are entered only in the official payment prompt or Paystack checkout. MaliHub never asks for them.
        </span>
      </p>
    </section>
  );
}
