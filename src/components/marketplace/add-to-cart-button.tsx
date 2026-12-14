"use client";

import React, { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ShoppingCart, Check, Zap } from "lucide-react";
import { toast } from "sonner";
import { trackShoppingEvent } from "@/lib/ga-shopping";
import { Button } from "@/components/ui/button";

/**
 * "Add to cart" for a listing.
 *
 * The POST to `/api/cart` carries only the productId and selected quantity — the
 * buyer identity, product existence, availability and stock caps are all
 * re-validated server-side from the session, so this component is purely
 * presentation: nothing here is trusted.
 */
export function AddToCartButton({
  productId,
  status,
  stock,
  purchasable,
  isLoggedIn,
  redirectTo,
  quantity = 1,
  unitPriceCents,
  intent = "cart",
  disabled = false,
  acquirePurchase,
  releasePurchase,
}: {
  productId: string;
  status: string;
  stock: number;
  /**
   * Supplier-sourced listings pass the server-computed availability here:
   * an unknown-count listing has stock 0 but IS purchasable, so the plain
   * `stock >= 1` rule must not mark it sold out. Omitted → classic rule.
   */
  purchasable?: boolean;
  isLoggedIn: boolean;
  redirectTo: string;
  quantity?: number;
  unitPriceCents?: number;
  intent?: "cart" | "checkout";
  disabled?: boolean;
  acquirePurchase?: () => boolean;
  releasePurchase?: () => void;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [added, setAdded] = useState(false);

  const isActive = status === "ACTIVE";
  const soldOut =
    !isActive || (purchasable !== undefined ? !purchasable : stock < 1);

  const variant = intent === "checkout" ? "primary" : "outline";
  const buttonClass = "h-11 w-full rounded-lg px-2 text-xs sm:text-sm";

  if (soldOut) {
    return <Button className={buttonClass} variant={variant} disabled>{status === "SOLD" ? "Sold out" : "Unavailable"}</Button>;
  }

  if (!isLoggedIn) {
    return (
      <Button asChild className={buttonClass} variant={variant}>
        <Link href={`/login?redirectTo=${encodeURIComponent(redirectTo)}`}>
          <ShoppingCart className="h-4 w-4" aria-hidden />
          {intent === "checkout" ? "Buy now" : "Add to cart"}
        </Link>
      </Button>
    );
  }

  function handleAdd() {
    if (disabled || (acquirePurchase && !acquirePurchase())) return;
    startTransition(async () => {
      try {
        const response = await fetch("/api/cart", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ productId, quantity }),
        });
        const payload = await response.json().catch(() => null);

        if (response.status === 401) {
          toast.error("Sign in to add items to your cart.");
          router.push(`/login?redirectTo=${encodeURIComponent(redirectTo)}`);
          return;
        }
        if (!response.ok || !payload?.success) {
          toast.error(payload?.error ?? "Could not add to cart. Please try again.");
          return;
        }

        trackShoppingEvent("add_to_cart", [{ item_id: productId, quantity, ...(unitPriceCents !== undefined ? { price: unitPriceCents / 100 } : {}) }]);

        if (intent === "checkout") {
          router.push("/checkout");
          return;
        }
        setAdded(true);
        toast.success("Added to cart");
        router.refresh();
        setTimeout(() => setAdded(false), 2000);
      } catch {
        toast.error("Could not add to cart. Please try again.");
      } finally {
        releasePurchase?.();
      }
    });
  }

  return (
    <Button className={buttonClass} variant={variant} onClick={handleAdd} disabled={isPending || disabled} data-analytics-event="add_to_cart">
      {added ? (
        <>
          <Check className="h-4 w-4" aria-hidden />
          Added
        </>
      ) : (
        <>
          {intent === "checkout" ? <Zap className="h-4 w-4" aria-hidden /> : <ShoppingCart className="h-4 w-4" aria-hidden />}
          {isPending ? "Please wait…" : intent === "checkout" ? "Buy now" : "Add to cart"}
        </>
      )}
    </Button>
  );
}
