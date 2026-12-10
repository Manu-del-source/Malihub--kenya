"use server";

import { rateLimit, formatRetryAfter } from "@/lib/rate-limit";
import { logServerError } from "@/lib/safe-log";
import { revalidatePath } from "next/cache";
import { getCurrentUser, isAdministratorRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  InventoryServiceError,
  confirmListingAvailability,
  convertListingToSupplierStock,
  setListingAvailability,
  updateSupplierPurchasePrice,
} from "@/modules/inventory/service";
import { productDetailPath } from "@/utils";
import type { ApiResult } from "@/types";
import type { ListingAvailability } from "@prisma/client";

/**
 * Seller/admin actions for supplier-based inventory.
 *
 * Thin wrappers around `@/modules/inventory/service`: session identity is
 * resolved here (never accepted from the client), the ownership/admin check
 * lives in the service, and every success revalidates the dashboards and the
 * affected storefront page. Availability edits, conversions and confirmations
 * are all single-row writes bounded by the shared per-user cart-mutate
 * limiter so a script can't churn notifications.
 */

async function requireInventoryActor() {
  const user = (await getCurrentUser())?.user;
  if (!user) throw new InventoryServiceError("You need to sign in first.", "forbidden");
  return { userId: user.id, isAdmin: isAdministratorRole(user.role) };
}

async function requireActionAllowance(userId: string) {
  const limit = await rateLimit.cartMutate(userId);
  if (!limit.success) {
    throw new InventoryServiceError(
      `Too many updates. Try again in ${formatRetryAfter(limit.reset)}.`,
      "invalid"
    );
  }
}

/** Revalidates every surface the change can appear on. */
async function revalidateInventory(productId: string) {
  const product = await prisma.product.findUnique({
    where: { id: productId },
    select: { slug: true },
  });
  revalidatePath("/seller/inventory");
  revalidatePath("/admin/inventory");
  revalidatePath("/seller/listings");
  revalidatePath("/marketplace");
  if (product) revalidatePath(productDetailPath(product.slug));
}

function toResult<T>(fn: () => Promise<T>): Promise<ApiResult<T>> {
  return fn()
    .then((data) => ({ success: true as const, data }))
    .catch((error) => {
      if (error instanceof InventoryServiceError) {
        return { success: false as const, error: error.message };
      }
      logServerError("Supplier stock action failed", error);
      return { success: false as const, error: "Something went wrong. Please try again." };
    });
}

/** Converts an existing listing (own stock) to supplier stock. */
export async function convertToSupplierStockAction(
  productId: string,
  availability: ListingAvailability,
  knownQuantity?: number | null
): Promise<ApiResult<{ productId: string; requiresConfirmation: true }>> {
  return toResult(async () => {
    const actor = await requireInventoryActor();
    await requireActionAllowance(actor.userId);
    const result = await convertListingToSupplierStock(prisma, {
      productId,
      availability,
      knownQuantity: knownQuantity ?? null,
      actor,
    });
    await revalidateInventory(productId);
    return { productId: result.productId, requiresConfirmation: true };
  });
}

/** Marks a supplier listing restocked or out of stock. */
export async function setListingAvailabilityAction(
  productId: string,
  availability: ListingAvailability
): Promise<ApiResult<{ productId: string; stockConfirmedAt: Date | null }>> {
  return toResult(async () => {
    const actor = await requireInventoryActor();
    await requireActionAllowance(actor.userId);
    const result = await setListingAvailability(prisma, { productId, availability, actor });
    await revalidateInventory(productId);
    return { productId: result.productId, stockConfirmedAt: result.stockConfirmedAt };
  });
}

/** Confirms supplier availability without editing the listing itself. */
export async function confirmSupplierStockAction(
  productId: string
): Promise<ApiResult<{ productId: string; stockConfirmedAt: Date; notifiedBuyers: number }>> {
  return toResult(async () => {
    const actor = await requireInventoryActor();
    await requireActionAllowance(actor.userId);
    const result = await confirmListingAvailability(prisma, { productId, actor });
    await revalidateInventory(productId);
    return {
      productId: result.productId,
      stockConfirmedAt: result.stockConfirmedAt,
      notifiedBuyers: result.notifiedBuyerIds.length,
    };
  });
}

/** Updates or clears the private supplier purchase price for one listing. */
export async function updateSupplierPurchasePriceAction(
  productId: string,
  purchasePriceCents: number | null
): Promise<ApiResult<{ productId: string; purchasePriceCents: number | null }>> {
  return toResult(async () => {
    const actor = await requireInventoryActor();
    await requireActionAllowance(actor.userId);
    const result = await updateSupplierPurchasePrice(prisma, {
      productId,
      purchasePriceCents,
      actor,
    });
    await revalidateInventory(productId);
    return result;
  });
}
