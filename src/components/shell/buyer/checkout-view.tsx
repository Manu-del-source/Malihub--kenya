"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Script from "next/script";
import Image from "next/image";
import Link from "next/link";
import {
  ChevronLeft,
  Loader2,
  Lock,
  ShoppingCart,
  CreditCard,
  TriangleAlert,
  MapPin,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

import type { CheckoutSummary } from "@/lib/payments/checkout-summary";
import {
  createCheckoutOrders,
  createSerializedTask,
  PAYMENT_METHODS,
  type CheckoutOrder,
} from "@/lib/payments/checkout-client";
import type { PaystackPhase } from "@/hooks/use-paystack-payment";
import { PaystackPaySection } from "@/components/shell/buyer/paystack-pay-section";
import { trackShoppingEvent } from "@/lib/ga-shopping";
import { formatKes } from "@/utils";

/**
 * The checkout screen.
 *
 * ─── Flow ───────────────────────────────────────────────────────────────────
 *  review  → the buyer sees the SERVER's cart and presses "Pay securely …".
 *  creating→ `POST /api/orders` (delivery details only) creates PENDING order(s) —
 *            one per seller — and reserves stock. Nothing is created before
 *            this click, so merely visiting checkout reserves nothing.
 *  paying  → the created order(s) are shown with the real amounts from the
 *            response; each order is payable in sequence from its own payment section.
 *            No payment prompt is sent before the buyer chooses a method.
 *
 * ─── What the browser never sends ───────────────────────────────────────────
 * No prices, subtotal, total, seller or buyer id, amount, currency or
 * provider setting. The order call sends a saved delivery address id only; the
 * initialization call sends the order id, chosen channel and wallet phone if needed. Everything else is server-derived.
 *
 * ─── Duplicate safety ───────────────────────────────────────────────────────
 * The CTA is disabled while working, the created orders live in component
 * state (pressing "Pay" again cannot re-create them), order creation is
 * single-flighted, and the server's cart claim is the real guarantee: a second
 * checkout of the same cart creates nothing. A retry of a payment reuses the
 * in-flight attempt server-side — it cannot start a second charge for the
 * same order.
 */

type Stage = "review" | "creating" | "paying";

/**
 * "Ask the seller to confirm availability" for an unknown-count supplier
 * line. Server-authoritative: the POST only records a request and notifies
 * the seller — it never unlocks payment by itself.
 */
function ConfirmationRequestButton({
  productId,
  requested,
  onRequested,
}: {
  productId: string;
  requested: boolean;
  onRequested: (productId: string) => void;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (requested) {
    return (
      <p className="text-xs font-medium text-amber-600 dark:text-amber-400">
        Confirmation requested — you&apos;ll be notified when the seller verifies it.
      </p>
    );
  }

  return (
    <span className="block">
      <button
        type="button"
        disabled={pending}
        onClick={async () => {
          setPending(true);
          setError(null);
          try {
            const response = await fetch(`/api/products/${productId}/stock-confirmation`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: "{}",
            });
            const payload = await response.json().catch(() => null);
            if (!response.ok || !payload?.success) {
              setError(payload?.error ?? "Could not send the request. Please try again.");
              return;
            }
            onRequested(productId);
          } catch {
            setError("Could not send the request. Please try again.");
          } finally {
            setPending(false);
          }
        }}
        className="text-xs font-semibold text-primary underline underline-offset-2 disabled:opacity-50"
      >
        {pending ? "Requesting…" : "Request availability confirmation"}
      </button>
      {error && <span className="ml-2 text-xs text-destructive">{error}</span>}
    </span>
  );
}

export type CheckoutViewProps = {
  summary: CheckoutSummary;
  addresses: Array<{ id: string; label: string; recipientName: string; phone: string; county: string; subCounty: string | null; town: string; area: string | null; building: string | null; landmark: string | null; isDefault: boolean }>;
  initialAddressId?: string | null;
  deliveryQuotes: Record<string, { feeCents: number; separate: boolean } | null>;
};

export function CheckoutView({ summary, addresses, initialAddressId, deliveryQuotes }: CheckoutViewProps) {
  const [stage, setStage] = useState<Stage>("review");
  const [selectedAddressId, setSelectedAddressId] = useState(initialAddressId ?? addresses[0]?.id ?? "");
  const selectedAddress = addresses.find((address) => address.id === selectedAddressId) ?? null;
  const [orders, setOrders] = useState<CheckoutOrder[]>([]);
  const router = useRouter();
  /** Optimistic local set — the server's `confirmationRequested` flag is the
   *  source of truth on the next refresh. */
  const [requestedProductIds, setRequestedProductIds] = useState<string[]>([]);

  const [error, setError] = useState<string | null>(null);
  const [phases, setPhases] = useState<Record<string, PaystackPhase>>({});

  // Keep one in-flight order-creation request for the current delivery details.
  // The server independently claims the cart transactionally against duplicate requests.
  const createOrdersOnce = useMemo(
    () =>
      createSerializedTask(() =>
        createCheckoutOrders({
          addressId: selectedAddressId,
        })
      ),
    [selectedAddressId]
  );

  const deliveryQuote = deliveryQuotes[selectedAddressId];
  const checkoutTotalCents = summary.subtotalCents + (deliveryQuote?.feeCents ?? 0);
  const blockedByStock = summary.unavailableCount > 0;
  const confirmationRequiredCount = summary.confirmationRequiredCount ?? 0;
  const nextOrderId = orders.find((order) => phases[order.id] !== "succeeded")?.id;

  async function handlePay() {
    if (stage !== "review") return;

    if (!selectedAddress) {
      setError("Add or select a delivery address before continuing.");
      return;
    }
    if (!deliveryQuote) {
      setError("Delivery pricing is unavailable for this address. Please contact support.");
      return;
    }
    setError(null);
    setStage("creating");

    const result = await createOrdersOnce();
    if (!result.ok) {
      setError(result.message);
      setStage("review");
      return;
    }
    trackShoppingEvent("begin_checkout", summary.groups.flatMap((group) => group.lines.filter((line) => line.isAvailable).map((line) => ({ item_id: line.productId, price: line.unitPriceCents / 100, quantity: line.quantity }))));
    setOrders(result.data);
    if (result.data.reduce((sum, order) => sum + order.totalCents, 0) !== checkoutTotalCents) {
      setError("The order total changed. Please review the updated amounts below before paying.");
      setStage("paying");
      return;
    }

    // Creation never sends a payment prompt. The buyer explicitly chooses
    // a method and confirms the authoritative total in the payment section.
    setStage("paying");
  }

  return (
    <>
      <Script
        src="https://js.paystack.co/v2/inline.js"
        strategy="afterInteractive"
      />
      {stage === "paying" ? (
        <div className="mx-auto w-full max-w-lg space-y-4">
          {error && <p role="alert" className="rounded-xl border border-warning/40 bg-warning/10 p-3 text-sm">{error}</p>}
          {orders.length > 1 && (
            <p className="text-sm text-muted-foreground">Each seller order is paid separately. Total for all orders: {formatKes(orders.reduce((sum, order) => sum + order.totalCents, 0))}.</p>
          )}
            <section className="flex flex-col gap-4">
              <div className="flex items-center justify-between gap-3">
                <h2 className="font-display text-lg font-medium">
                  {orders.length === 1 ? "Complete your payment" : "Complete your payments"}
                </h2>
                {orders.length > 1 && <Badge variant="default">{orders.length} orders</Badge>}
              </div>

              {orders.map((order) => (
                <PaystackPaySection
                  key={order.id}
                  disabled={order.id !== nextOrderId}
                  disabledReason={order.id !== nextOrderId ? "Complete the previous order first." : undefined}
                  onPhaseChange={(phase) => setPhases((previous) => ({ ...previous, [order.id]: phase }))}
                  order={{
                    id: order.id,
                    orderNumber: order.orderNumber,
                    totalCents: order.totalCents,
                    sellerName:
                      orders.length > 1
                        ? summary.groups.find((group) => group.sellerId === order.sellerId)
                            ?.sellerName
                        : undefined,
                  }}
                />
              ))}
            </section>
          <Link href="/buyer/orders" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
            <ShoppingCart className="h-4 w-4" aria-hidden /> Your orders
          </Link>
        </div>
      ) : (
      <div className="flex min-w-0 flex-col gap-4 sm:gap-6 lg:flex-row lg:items-start lg:gap-8">
        <div className="flex min-w-0 flex-1 flex-col gap-4 sm:gap-6">
          {/* ── Delivery address ─────────────────────────────────────────── */}
          <section className="glass rounded-xl p-4 sm:rounded-2xl sm:p-5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <MapPin className="h-4 w-4" aria-hidden />
                </span>
                <div>
                  <h2 className="font-display text-lg font-medium">Delivery address</h2>
                  <p className="text-xs text-muted-foreground">Where should we deliver your order?</p>
                </div>
              </div>
              <Link href="/account/addresses?returnTo=%2Fcheckout" className="shrink-0 text-xs font-semibold text-primary-300 hover:underline">
                {addresses.length ? "Manage" : "Add address"}
              </Link>
            </div>

            {addresses.length ? (
              <div className="mt-4 space-y-2">
                {addresses.length > 1 && (
                  <label className="block text-xs font-medium text-muted-foreground">
                    Choose saved address
                    <select
                      value={selectedAddressId}
                      disabled={stage !== "review"}
                      onChange={(event) => setSelectedAddressId(event.target.value)}
                      className="mt-1.5 h-11 w-full rounded-xl border border-border bg-background px-3 text-sm text-foreground"
                    >
                      {addresses.map((address) => (
                        <option key={address.id} value={address.id}>
                          {address.label} - {address.town}, {address.county}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {selectedAddress && (
                  <div className="rounded-xl border border-primary/30 bg-primary/5 p-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold">{selectedAddress.recipientName} <span className="ml-1 text-xs font-normal text-muted-foreground">· {selectedAddress.label}</span></p>
                        <p className="mt-1 text-xs text-muted-foreground">{selectedAddress.phone}</p>
                        <p className="mt-1 text-sm">
                          {[selectedAddress.building, selectedAddress.area, selectedAddress.town, selectedAddress.subCounty, selectedAddress.county].filter(Boolean).join(", ")}
                        </p>
                        {selectedAddress.landmark && <p className="mt-1 text-xs text-muted-foreground">Near {selectedAddress.landmark}</p>}
                      </div>
                      <span className="rounded-full bg-primary/10 px-2 py-1 text-[10px] font-medium text-primary-300">Selected</span>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="mt-4 rounded-xl border border-dashed border-border px-4 py-5 text-center">
                <p className="text-sm font-medium">No delivery address saved</p>
                <p className="mt-1 text-xs text-muted-foreground">Add an address to continue to payment.</p>
                <Link href="/account/addresses?returnTo=%2Fcheckout" className="mt-3 inline-flex min-h-10 items-center justify-center rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground">
                  + Add delivery address
                </Link>
              </div>
            )}

          </section>

          {/* ── Your order (server cart, grouped per seller) ───────────────── */}
          <section className="glass rounded-xl sm:rounded-2xl">
            <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3.5 sm:px-6 sm:py-4">
              <h2 className="font-display text-lg font-medium">Your order</h2>
              {summary.sellerCount > 1 && (
                <Badge variant="cyan">{summary.sellerCount} sellers</Badge>
              )}
            </div>

            <div className="divide-y divide-border">
              {summary.groups.map((group) => (
                <div key={group.sellerId} className="px-4 py-3.5 sm:px-6 sm:py-4">
                  <p className="text-xs uppercase tracking-wide text-muted-foreground">
                    Sold by {group.sellerName}
                  </p>
                  <ul className="mt-3 flex flex-col gap-3">
                    {group.lines.map((line) => (
                      <li key={line.id} className="flex items-center gap-3">
                        <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-lg border border-border bg-muted">
                          {line.imageUrl && (
                            <Image
                              src={line.imageUrl}
                              alt={line.title}
                              fill
                              sizes="48px"
                              className="object-cover"
                            />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium">{line.title}</p>
                          <p className="text-xs text-muted-foreground">
                            {line.quantityUnknown || line.inventorySource === "SUPPLIER_STOCK"
                              ? `${line.availabilityLabel ?? "Supplier stock"} · Qty ${line.quantity}`
                              : `Qty ${line.quantity}`}{" "}
                            · {formatKes(line.unitPriceCents)} each
                            {!line.isAvailable && (
                              <span className="ml-1 text-destructive">· no longer available</span>
                            )}
                          </p>
                          {line.isAvailable &&
                            line.requiresStockConfirmation &&
                            line.productId && (
                              <span className="mt-1 block">
                                <ConfirmationRequestButton
                                  productId={line.productId}
                                  requested={
                                    line.confirmationRequested ||
                                    requestedProductIds.includes(line.productId)
                                  }
                                  onRequested={(id) => {
                                    setRequestedProductIds((previous) =>
                                      previous.includes(id) ? previous : [...previous, id]
                                    );
                                    router.refresh();
                                  }}
                                />
                              </span>
                            )}
                        </div>
                        <p className="shrink-0 font-mono text-sm tabular-nums">
                          {line.isAvailable ? formatKes(line.lineTotalCents) : "—"}
                        </p>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>

            <dl className="space-y-2 border-t border-border px-4 py-4 text-sm sm:px-6">
              <div className="flex items-center justify-between">
                <dt className="text-muted-foreground">Subtotal</dt>
                <dd className="font-mono tabular-nums">{formatKes(summary.subtotalCents)}</dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-muted-foreground">Delivery {summary.sellerCount > 1 && "(all sellers)"}</dt>
                <dd className="text-right">{deliveryQuote ? (deliveryQuote.separate ? "Arranged separately" : formatKes(deliveryQuote.feeCents)) : "Unavailable"}</dd>
              </div>
              <div className="flex items-center justify-between border-t border-border pt-2 text-base font-medium">
                <dt>Total</dt>
                <dd className="font-mono tabular-nums text-primary-400">
                  {formatKes(checkoutTotalCents)}
                </dd>
              </div>
            </dl>

            {confirmationRequiredCount > 0 && !blockedByStock && (
              <div className="mx-5 mb-5 flex items-start gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm sm:mx-6">
                <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" aria-hidden />
                <p className="text-amber-600 dark:text-amber-400">
                  {confirmationRequiredCount === 1
                    ? "One item needs the seller to confirm availability before you can pay."
                    : `${confirmationRequiredCount} items need the seller to confirm availability before you can pay.`}{" "}
                  Use the request button on the item above — payment stays locked until the
                  seller confirms.
                </p>
              </div>
            )}

            {blockedByStock && (
              <div className="mx-5 mb-5 flex items-start gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm sm:mx-6">
                <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" aria-hidden />
                <p className="text-amber-600 dark:text-amber-400">
                  {summary.unavailableCount === 1
                    ? "One item is no longer available and must be removed before you can pay."
                    : `${summary.unavailableCount} items are no longer available and must be removed before you can pay.`}{" "}
                  <Link href="/buyer/cart" className="underline">
                    Back to cart
                  </Link>
                </p>
              </div>
            )}
          </section>

        </div>

        {/* ── Payment method + action ──────────────────────────────────────── */}
        <aside className="w-full lg:w-96">
          <div className="glass rounded-xl p-4 sm:rounded-2xl sm:p-6 lg:sticky lg:top-6">
            <h2 className="font-display text-lg font-medium">Payment method</h2>

            <div className="mt-4 flex flex-col gap-3">
              {PAYMENT_METHODS.map((method) => {
                const selected = method.id === "paystack";
                return (
                  <label
                    key={method.id}
                    className={`flex cursor-default items-start gap-3 rounded-xl border p-4 ${
                      selected ? "border-primary/50 bg-primary/5" : "border-border"
                    }`}
                  >
                    <span
                      aria-hidden
                      className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                        selected ? "border-primary-400" : "border-border"
                      }`}
                    >
                      {selected && <span className="h-2 w-2 rounded-full bg-primary-400" />}
                    </span>
                    <span className="min-w-0">
                      <span className="flex items-center gap-2 text-sm font-medium">
                        <CreditCard className="h-4 w-4 text-primary-400" aria-hidden />
                        {method.label}
                      </span>
                      <span className="mt-1 block text-xs text-muted-foreground">
                        {method.description}
                      </span>
                    </span>
                    <input
                      type="radio"
                      name="paymentMethod"
                      value={method.id}
                      checked
                      readOnly
                      className="sr-only"
                    />
                  </label>
                );
              })}

            </div>

            {stage === "review" && (
              <Button
                type="button"
                className="mt-5 w-full"
                onClick={() => void handlePay()} data-analytics-event="checkout_started"
                disabled={
                  blockedByStock ||
                  confirmationRequiredCount > 0 ||
                  summary.totalCents <= 0 ||
                  !selectedAddressId ||
                  !deliveryQuote
                }
              >
                {`Continue to payment · ${formatKes(checkoutTotalCents)}`}
              </Button>
            )}

            {stage === "creating" && (
              <Button type="button" className="mt-5 w-full" disabled>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                Creating your order…
              </Button>
            )}

            {error && (
              <div
                className="mt-4 flex items-start gap-2 rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-xs"
                role="alert"
              >
                <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-destructive" aria-hidden />
                <span>{error}</span>
              </div>
            )}

            {stage === "review" && (
              <p className="mt-4 flex items-start gap-2 text-xs text-muted-foreground">
                <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                <span>
                  Choose M-Pesa, Airtel Money or card on the next screen. MaliHub never
                  receives your card details or payment PIN.
                </span>
              </p>
            )}

            {stage === "review" && (
              <Link
                href="/buyer/cart"
                className="mt-4 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
              >
                <ChevronLeft className="h-3.5 w-3.5" aria-hidden />
                Back to cart
              </Link>
            )}

          </div>
        </aside>
      </div>
      )}
    </>
  );
}
