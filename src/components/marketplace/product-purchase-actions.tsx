"use client";

import React, { useEffect, useRef, useState, type ReactNode } from "react";
import { trackShoppingEvent } from "@/lib/ga-shopping";
import { Minus, Plus } from "lucide-react";
import { AddToCartButton } from "@/components/marketplace/add-to-cart-button";
import { getUnitPriceCents, type ProductPriceTierInput } from "@/lib/pricing/product-price-tiers";
import { formatKes } from "@/utils";

export function ProductPurchaseActions({
  productId,
  status,
  stock,
  availability,
  isLoggedIn,
  redirectTo,
  chatAction,
  basePriceCents,
  priceTiers,
}: {
  productId: string;
  status: string;
  stock: number;
  /**
   * Set for supplier-sourced listings: replaces the exact-count display and
   * cap with the seller-confirmed availability. `quantityUnknown` listings
   * have no remaining-count cap (there is no honest number to cap against)
   * — checkout re-validates availability and the seller's confirmation.
   */
  availability?: {
    label: string;
    purchasable: boolean;
    quantityUnknown: boolean;
  };
  isLoggedIn: boolean;
  redirectTo: string;
  chatAction: ReactNode;
  basePriceCents: number;
  priceTiers: ProductPriceTierInput[];
}) {
  const [quantity, setQuantity] = useState(1);
  const [purchasePending, setPurchasePending] = useState(false);
  const purchaseLock = useRef(false);
  const unavailable =
    status !== "ACTIVE" || (availability ? !availability.purchasable : stock < 1);
  const maxQuantity = availability?.quantityUnknown ? 9999 : Math.max(1, stock);
  const stockLabel = availability
    ? availability.label
    : stock > 0
      ? `${stock} available`
      : "Out of stock";
  const selectedUnitPrice = getUnitPriceCents(basePriceCents, priceTiers, quantity);

  const trackedProduct = useRef<string | null>(null);
  useEffect(() => {
    const track = () => {
      if (trackedProduct.current === productId) return;
      if (trackShoppingEvent("view_item", [{ item_id: productId, price: basePriceCents / 100, quantity: 1 }])) trackedProduct.current = productId;
    };
    track();
    // Consent may be granted after the page mounts; the tag loads asynchronously.
    const retry = window.setInterval(track, 1000);
    return () => window.clearInterval(retry);
  }, [productId, basePriceCents]);

  function decrease() {
    setQuantity((current) => Math.max(1, current - 1));
  }

  function increase() {
    setQuantity((current) => Math.min(maxQuantity, current + 1));
  }

  function acquirePurchase() {
    if (purchaseLock.current) return false;
    purchaseLock.current = true;
    setPurchasePending(true);
    return true;
  }

  function releasePurchase() {
    purchaseLock.current = false;
    setPurchasePending(false);
  }

  const purchaseProps = { productId, status, stock, purchasable: availability?.purchasable, isLoggedIn, redirectTo, quantity, unitPriceCents: selectedUnitPrice, disabled: purchasePending, acquirePurchase, releasePurchase };

  return (
    <>
      <div className="space-y-3">
        {priceTiers.length > 0 && <p className="text-sm font-semibold text-primary">{formatKes(selectedUnitPrice)} <span className="text-xs font-normal text-muted-foreground">per unit at this quantity</span></p>}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="text-sm font-medium text-foreground" id="product-quantity-label">Quantity</label>
          <div className="inline-flex h-11 items-center rounded-lg border border-border bg-background">
            <button
              type="button"
              onClick={decrease}
              disabled={quantity <= 1 || unavailable || purchasePending}
              aria-label="Decrease quantity"
              className="flex h-11 w-11 items-center justify-center rounded-l-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Minus className="h-4 w-4" aria-hidden />
            </button>
            <output aria-labelledby="product-quantity-label" aria-live="polite" className="min-w-9 text-center font-mono text-sm font-semibold tabular-nums">
              {quantity}
            </output>
            <button
              type="button"
              onClick={increase}
              disabled={quantity >= maxQuantity || unavailable || purchasePending}
              aria-label="Increase quantity"
              className="flex h-11 w-11 items-center justify-center rounded-r-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Plus className="h-4 w-4" aria-hidden />
            </button>
          </div>
          <span className="text-xs text-muted-foreground">{stockLabel}</span>
        </div>

        {availability && availability.purchasable && (
          <p className="text-xs leading-5 text-muted-foreground">
            {availability.quantityUnknown
              ? "Stock is held by our supplier — the seller confirms availability before your payment. Exact quantities aren't shown."
              : "Availability is confirmed with the supplier before your payment."}
          </p>
        )}

        {!unavailable ? (
          <div className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background px-3 pt-2 shadow-[0_-4px_16px_rgba(0,0,0,0.12)] pb-[calc(env(safe-area-inset-bottom)+0.5rem)] lg:static lg:border-0 lg:bg-transparent lg:p-0 lg:shadow-none">
            <div className="mx-auto max-w-lg space-y-2 lg:max-w-none">
              <div className="flex flex-wrap items-baseline justify-between gap-1 text-xs">
                <span className="text-muted-foreground">Subtotal · {quantity} {quantity === 1 ? "item" : "items"}</span>
                <span className="font-bold tabular-nums text-primary">{formatKes(selectedUnitPrice * quantity)}</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <AddToCartButton {...purchaseProps} />
                <AddToCartButton {...purchaseProps} intent="checkout" />
              </div>
              {!isLoggedIn && <p className="text-center text-[11px] text-muted-foreground">Sign in to complete your purchase</p>}
            </div>
          </div>
        ) : (
          <AddToCartButton {...purchaseProps} />
        )}
        {chatAction}
      </div>
    </>
  );
}
