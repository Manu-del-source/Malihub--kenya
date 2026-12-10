"use client";

import { useTransition } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { Minus, Plus, ShoppingCart, Trash2, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/shared/empty-state";
import { CHECKOUT_PATH } from "@/lib/payments/checkout-client";
import { formatKes, productDetailPath } from "@/utils";

/**
 * Buyer cart.
 *
 * Every mutation goes through the `/api/cart` route handler, which resolves
 * the buyer from the server session — no userId, price or ownership ever
 * travels in these payloads. On success the server components are re-read
 * (`router.refresh()`), so the totals shown are always recomputed from the
 * database, never from client-side arithmetic.
 *
 * "Proceed to checkout" is navigation ONLY. It goes to `/checkout`, which
 * re-reads the cart server-side; the order is created there, when the buyer
 * explicitly presses "Pay … with M-Pesa". Browsing into checkout therefore
 * reserves no stock and creates no order, and this button carries no price or
 * product data with it.
 */

export type CartItemDto = {
  id: string;
  productId: string;
  slug: string;
  title: string;
  imageUrl: string;
  sellerName: string;
  quantity: number;
  unitPriceCents: number;
  lineTotalCents: number;
  isAvailable: boolean;
  stockAvailable: number;
  /** SUPPLIER_STOCK lines show availability instead of a remaining count. */
  inventorySource: "OWN_STOCK" | "SUPPLIER_STOCK";
  quantityUnknown: boolean;
  stockAvailability: string | null;
  availabilityLabel: string | null;
  /** Unknown-count supplier stock whose seller confirmation is missing/expired:
   *  the buyer must request it before payment (not before adding to cart). */
  requiresStockConfirmation: boolean;
  confirmationRequested: boolean;
};

async function callCart(
  method: "PATCH" | "DELETE" | "POST",
  body: Record<string, unknown>
): Promise<{ ok: boolean; error?: string }> {
  const response = await fetch("/api/cart", {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload?.success) {
    return { ok: false, error: payload?.error ?? "Something went wrong. Please try again." };
  }
  return { ok: true };
}

async function requestStockConfirmation(
  productId: string
): Promise<{ ok: boolean; error?: string }> {
  const response = await fetch(`/api/products/${productId}/stock-confirmation`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{}",
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload?.success) {
    return { ok: false, error: payload?.error ?? "Could not send the request. Please try again." };
  }
  return { ok: true };
}

export function CartView({
  items,
  subtotalCents,
}: {
  items: CartItemDto[];
  subtotalCents: number;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  function mutate(fn: () => Promise<{ ok: boolean; error?: string }>) {
    startTransition(async () => {
      const result = await fn();
      if (!result.ok) {
        toast.error(result.error ?? "Something went wrong. Please try again.");
        // The listing may have changed underneath us — re-read server state.
        router.refresh();
        return;
      }
      router.refresh();
    });
  }

  function changeQuantity(item: CartItemDto, next: number) {
    if (next < 1 || next === item.quantity) return;
    mutate(() => callCart("PATCH", { productId: item.productId, quantity: next }));
  }

  function removeItem(item: CartItemDto) {
    mutate(() => callCart("DELETE", { productId: item.productId }));
  }

  function askConfirmation(item: CartItemDto) {
    mutate(async () => {
      const result = await requestStockConfirmation(item.productId);
      if (result.ok) toast.success("Confirmation requested — the seller will verify availability.");
      return result;
    });
  }

  if (items.length === 0) {
    return (
      <EmptyState
        icon={ShoppingCart}
        title="Your cart is empty."
        description="Find something you like in the marketplace and add it to your cart."
        actionLabel="Discover products →"
        actionHref="/marketplace"
      />
    );
  }

  const unavailable = items.filter((item) => !item.isAvailable);

  // Checkout is blocked — not silently trimmed — when a line can no longer be
  // purchased. The checkout transaction would refuse the whole cart anyway
  // (`checkoutCart` throws `unavailable`), so letting the buyer press through
  // would only produce an error on the next screen.
  const canCheckout = unavailable.length === 0 && subtotalCents > 0;

  return (
    <div className="flex flex-col gap-8 lg:flex-row lg:items-start">
      <div className="flex-1">
        {unavailable.length > 0 && (
          <div className="mb-4 flex items-start gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm">
            <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" aria-hidden />
            <p className="text-amber-600 dark:text-amber-400">
              {unavailable.length === 1
                ? "1 item is no longer available. Remove it to continue to checkout."
                : `${unavailable.length} items are no longer available. Remove them to continue to checkout.`}
            </p>
          </div>
        )}

        <div className="glass flex flex-col divide-y divide-border rounded-2xl">
          {items.map((item) => (
            <div key={item.id} className="flex gap-4 p-5">
              <Link
                href={productDetailPath(item.slug)}
                className="relative h-20 w-20 shrink-0 overflow-hidden rounded-lg border border-border bg-muted"
              >
                {item.imageUrl && (
                  <Image
                    src={item.imageUrl}
                    alt={item.title}
                    fill
                    sizes="80px"
                    className="object-cover"
                  />
                )}
              </Link>

              <div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Link
                      href={productDetailPath(item.slug)}
                      className="block truncate text-sm font-medium hover:text-primary-400"
                    >
                      {item.title}
                    </Link>
                    <p className="truncate text-xs text-muted-foreground">{item.sellerName}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeItem(item)}
                    disabled={isPending}
                    aria-label={`Remove ${item.title} from cart`}
                    className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive disabled:opacity-50"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden />
                  </button>
                </div>

                {!item.isAvailable ? (
                  <p className="mt-2 text-xs font-medium text-destructive">
                    {item.inventorySource === "SUPPLIER_STOCK" && item.availabilityLabel
                      ? item.availabilityLabel
                      : "No longer available"}
                  </p>
                ) : (
                  <div className="mt-3 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-1 rounded-full border border-border">
                      <button
                        type="button"
                        onClick={() => changeQuantity(item, item.quantity - 1)}
                        disabled={isPending || item.quantity <= 1}
                        aria-label="Decrease quantity"
                        className="flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground transition-colors hover:text-foreground disabled:opacity-40"
                      >
                        <Minus className="h-3.5 w-3.5" aria-hidden />
                      </button>
                      <span className="w-8 text-center font-mono text-sm tabular-nums">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => changeQuantity(item, item.quantity + 1)}
                        disabled={
                          isPending ||
                          (!item.quantityUnknown && item.quantity >= item.stockAvailable)
                        }
                        aria-label="Increase quantity"
                        className="flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground transition-colors hover:text-foreground disabled:opacity-40"
                      >
                        <Plus className="h-3.5 w-3.5" aria-hidden />
                      </button>
                    </div>
                    <p className="font-mono text-sm font-medium tabular-nums">
                      {formatKes(item.lineTotalCents)}
                    </p>
                  </div>
                )}
                {item.isAvailable &&
                  !item.quantityUnknown &&
                  item.quantity >= item.stockAvailable && (
                    <p className="mt-1.5 text-xs text-muted-foreground">
                      All {item.stockAvailable} available units are in your cart.
                    </p>
                  )}
                {item.isAvailable && item.inventorySource === "SUPPLIER_STOCK" && (
                  <p className="mt-1.5 text-xs text-muted-foreground">
                    {item.quantityUnknown
                      ? (item.availabilityLabel ?? "Supplier stock")
                      : `${item.availabilityLabel ?? "Supplier stock"} · ${item.stockAvailable} known`}
                  </p>
                )}
                {item.isAvailable && item.requiresStockConfirmation && (
                  <div className="mt-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2">
                    <p className="text-xs leading-5 text-amber-600 dark:text-amber-400">
                      The seller must confirm availability before you can pay for this item.
                    </p>
                    {item.confirmationRequested ? (
                      <p className="mt-1 text-xs font-medium text-amber-600 dark:text-amber-400">
                        Confirmation requested — you&apos;ll be notified when it&apos;s verified.
                      </p>
                    ) : (
                      <button
                        type="button"
                        onClick={() => askConfirmation(item)}
                        disabled={isPending}
                        className="mt-1 text-xs font-semibold text-primary underline underline-offset-2 disabled:opacity-50"
                      >
                        Request availability confirmation
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      <aside className="w-full lg:w-80">
        <div className="glass rounded-2xl p-6">
          <h2 className="font-display text-lg font-medium">Order summary</h2>
          <dl className="mt-4 space-y-2 text-sm">
            <div className="flex items-center justify-between">
              <dt className="text-muted-foreground">Subtotal</dt>
              <dd className="font-mono tabular-nums">{formatKes(subtotalCents)}</dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-muted-foreground">Delivery</dt>
              <dd className="text-xs text-muted-foreground">Arranged with the seller</dd>
            </div>
          </dl>
          <div className="mt-4 flex items-center justify-between border-t border-border pt-4">
            <span className="text-sm font-medium">Total</span>
            <span className="font-mono text-xl font-medium tabular-nums text-primary-400">
              {formatKes(subtotalCents)}
            </span>
          </div>

          {canCheckout ? (
            <Button asChild className="mt-5 w-full">
              <Link href={CHECKOUT_PATH}>Proceed to checkout</Link>
            </Button>
          ) : (
            <Button className="mt-5 w-full" disabled>
              Proceed to checkout
            </Button>
          )}
          <p className="mt-3 text-center text-xs text-muted-foreground">
            You&apos;ll review the order and pay with M-Pesa on the next step. Nothing is
            reserved until you press pay.
          </p>
        </div>
      </aside>
    </div>
  );
}
