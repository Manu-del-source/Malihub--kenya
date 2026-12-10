import "server-only";
import { notifyUser } from "@/modules/notifications";
import { logAuditEvent } from "@/services/audit-service";
import { productDetailPath } from "@/utils";
import {
  isQuantityUnknown,
  isSupplierStock,
} from "@/lib/inventory/supplier-stock";
import type { ListingAvailability } from "@prisma/client";
import type { Prisma, PrismaClient } from "@prisma/client";

/**
 * Supplier-based inventory operations — conversion, availability/confirmation
 * updates and supplier purchase-price maintenance for seller & admin
 * dashboards, plus the buyer's availability-confirmation request.
 *
 * ─── Authorization ──────────────────────────────────────────────────────────
 * Every mutation resolves the product first and requires either ownership
 * (`product.ownerId === actorUserId`) or an administrator role — a caller
 * never supplies an ownerId, and an id alone never grants access.
 *
 * ─── What these writes never do ─────────────────────────────────────────────
 * They never touch `products.quantity` of an OWN_STOCK listing, never invent
 * a quantity for supplier stock (unknown stays 0), and never write supplier
 * costs/contacts into audit metadata (see audit-service metadata rules).
 *
 * ─── Store injection ────────────────────────────────────────────────────────
 * Same DI shape as the cart/order modules: callers pass a Prisma handle so
 * the authorization and state rules are unit-testable against an in-memory
 * fake. Notifications/audit go through the shared services (their own
 * `prisma` import is what tests mock at the module boundary).
 */

export type InventoryErrorCode =
  | "not_found"
  | "forbidden"
  | "invalid"
  | "not_supplier_stock"
  /** The listing doesn't use supplier stock, so no confirmation applies. */
  | "not_applicable";

/** A user-fixable inventory problem, with copy safe to show in the UI. */
export class InventoryServiceError extends Error {
  readonly code: InventoryErrorCode;

  constructor(message: string, code: InventoryErrorCode) {
    super(message);
    this.name = "InventoryServiceError";
    this.code = code;
  }
}

export type InventoryStore = Pick<
  PrismaClient,
  "product" | "listingSupplierDetail" | "stockConfirmationRequest" | "$transaction"
>;

export type InventoryActor = {
  userId: string;
  isAdmin: boolean;
};

type ProductAuthRow = {
  id: string;
  ownerId: string;
  title: string;
  slug: string;
  status: string;
  inventorySource: string;
  stockAvailability: ListingAvailability | null;
  stockConfirmedAt: Date | null;
  quantity: number;
};

const PRODUCT_AUTH_SELECT = {
  id: true,
  ownerId: true,
  title: true,
  slug: true,
  status: true,
  inventorySource: true,
  stockAvailability: true,
  stockConfirmedAt: true,
  quantity: true,
} satisfies Prisma.ProductSelect;

/**
 * Resolves a listing the actor is allowed to manage. Administrators may act
 * on any listing (support workflows); everyone else only on their own.
 */
async function requireManageableProduct(
  db: InventoryStore,
  productId: string,
  actor: InventoryActor
): Promise<ProductAuthRow> {
  const product = await db.product.findUnique({
    where: { id: productId },
    select: PRODUCT_AUTH_SELECT,
  });
  if (!product) {
    throw new InventoryServiceError("That listing no longer exists.", "not_found");
  }
  if (product.ownerId !== actor.userId && !actor.isAdmin) {
    throw new InventoryServiceError("You don't have access to this listing.", "forbidden");
  }
  return product;
}

function requireSupplierStock(product: ProductAuthRow): void {
  if (!isSupplierStock(product.inventorySource)) {
    throw new InventoryServiceError(
      "This listing is not sourced from a supplier.",
      "not_supplier_stock"
    );
  }
}

export type ConvertResult = {
  productId: string;
  inventorySource: "SUPPLIER_STOCK";
  stockAvailability: ListingAvailability;
  quantity: number;
  requiresConfirmation: true;
};

/**
 * Converts an existing listing to supplier stock.
 *
 * The exact count becomes UNKNOWN (`quantity` → 0) unless the caller
 * explicitly supplies one, and no confirmation is stamped: buyers must
 * request availability confirmation (or the seller confirms from the
 * dashboard) before the first purchase. Existing OWN_STOCK quantities are
 * never touched by anything other than this explicit action.
 */
export async function convertListingToSupplierStock(
  db: InventoryStore,
  input: {
    productId: string;
    availability: ListingAvailability;
    knownQuantity?: number | null;
    actor: InventoryActor;
  }
): Promise<ConvertResult> {
  const product = await requireManageableProduct(db, input.productId, input.actor);
  if (isSupplierStock(product.inventorySource)) {
    throw new InventoryServiceError(
      "This listing is already sourced from a supplier.",
      "invalid"
    );
  }
  const VALID_AVAILABILITY: ListingAvailability[] = [
    "IN_STOCK",
    "LIMITED_STOCK",
    "AVAILABLE_ON_ORDER",
    "OUT_OF_STOCK",
  ];
  if (!VALID_AVAILABILITY.includes(input.availability)) {
    throw new InventoryServiceError("Select the current availability.", "invalid");
  }

  const knownQuantity =
    typeof input.knownQuantity === "number" &&
    Number.isInteger(input.knownQuantity) &&
    input.knownQuantity > 0
      ? input.knownQuantity
      : 0;

  const updated = await db.product.update({
    where: { id: product.id },
    data: {
      inventorySource: "SUPPLIER_STOCK",
      stockAvailability: input.availability,
      quantity: knownQuantity,
      // Deliberately NOT stamped: converting is a sourcing change, not a
      // stock confirmation. The seller confirms separately.
      stockConfirmedAt: null,
    },
    select: {
      id: true,
      inventorySource: true,
      stockAvailability: true,
      quantity: true,
      stockConfirmedAt: true,
    },
  });

  await logAuditEvent({
    action: "listing.supplier_stock_converted",
    actorId: input.actor.userId,
    targetType: "product",
    targetId: product.id,
    metadata: {
      availability: input.availability,
      quantityKnown: knownQuantity > 0,
    },
  }).catch(() => undefined);

  return {
    productId: updated.id,
    inventorySource: "SUPPLIER_STOCK",
    stockAvailability: updated.stockAvailability ?? input.availability,
    quantity: updated.quantity,
    requiresConfirmation: true,
  };
}

/**
 * Marks a supplier listing restocked (IN_STOCK / LIMITED_STOCK /
 * AVAILABLE_ON_ORDER) or out of stock. Any non-out-of-stock state stamps a
 * fresh confirmation — declaring "available again" *is* a confirmation —
 * while OUT_OF_STOCK clears it so nothing can ride an old confirmation.
 */
export async function setListingAvailability(
  db: InventoryStore,
  input: {
    productId: string;
    availability: ListingAvailability;
    actor: InventoryActor;
  }
): Promise<{ productId: string; stockAvailability: ListingAvailability; stockConfirmedAt: Date | null }> {
  const product = await requireManageableProduct(db, input.productId, input.actor);
  requireSupplierStock(product);

  const isOutOfStock = input.availability === "OUT_OF_STOCK";
  const updated = await db.product.update({
    where: { id: product.id },
    data: {
      stockAvailability: input.availability,
      stockConfirmedAt: isOutOfStock ? null : new Date(),
    },
    select: { id: true, stockAvailability: true, stockConfirmedAt: true },
  });

  await logAuditEvent({
    action: "listing.availability_updated",
    actorId: input.actor.userId,
    targetType: "product",
    targetId: product.id,
    metadata: { availability: input.availability },
  }).catch(() => undefined);

  return {
    productId: updated.id,
    stockAvailability: updated.stockAvailability ?? input.availability,
    stockConfirmedAt: updated.stockConfirmedAt,
  };
}

export type ConfirmResult = {
  productId: string;
  stockConfirmedAt: Date;
  /** Buyers whose pending request this confirmation resolved. */
  notifiedBuyerIds: string[];
};

/**
 * Confirms supplier availability for a listing WITHOUT editing the listing
 * itself: stamps `stockConfirmedAt` (opening the 48h checkout window for
 * unknown-count stock) and resolves every pending buyer request, notifying
 * those buyers that checkout is unblocked.
 */
export async function confirmListingAvailability(
  db: InventoryStore,
  input: { productId: string; actor: InventoryActor }
): Promise<ConfirmResult> {
  const product = await requireManageableProduct(db, input.productId, input.actor);
  requireSupplierStock(product);

  const confirmedAt = new Date();
  const pending = await db.stockConfirmationRequest.findMany({
    where: { productId: product.id, status: "PENDING" },
    select: { id: true, buyerId: true },
  });

  const notifiedBuyerIds = await db.$transaction(async (tx) => {
    await tx.product.update({
      where: { id: product.id },
      data: { stockConfirmedAt: confirmedAt },
      select: { id: true },
    });
    if (pending.length > 0) {
      await tx.stockConfirmationRequest.updateMany({
        where: { id: { in: pending.map((row) => row.id) }, status: "PENDING" },
        data: { status: "CONFIRMED", resolvedAt: confirmedAt },
      });
    }
    return [...new Set(pending.map((row) => row.buyerId))];
  });

  // Notifications fire after the commit: a delivery failure must never roll
  // back a confirmation that already happened.
  await Promise.all(
    notifiedBuyerIds.map((buyerId) =>
      notifyUser({
        userId: buyerId,
        type: "STOCK_CONFIRMATION",
        title: "Availability confirmed",
        body: `The seller confirmed stock for "${product.title}". You can complete your checkout now.`,
        linkUrl: productDetailPath(product.slug),
      }).catch(() => undefined)
    )
  );

  await logAuditEvent({
    action: "listing.stock_confirmed",
    actorId: input.actor.userId,
    targetType: "product",
    targetId: product.id,
    metadata: { resolvedRequests: notifiedBuyerIds.length },
  }).catch(() => undefined);

  return { productId: product.id, stockConfirmedAt: confirmedAt, notifiedBuyerIds };
}

/**
 * Updates (or clears) the private supplier purchase price for one listing.
 * The price lives on `listing_supplier_details` — never on audit metadata
 * and never in any buyer-facing projection.
 */
export async function updateSupplierPurchasePrice(
  db: InventoryStore,
  input: {
    productId: string;
    purchasePriceCents: number | null;
    actor: InventoryActor;
  }
): Promise<{ productId: string; purchasePriceCents: number | null }> {
  const product = await requireManageableProduct(db, input.productId, input.actor);
  requireSupplierStock(product);

  const purchasePriceCents =
    typeof input.purchasePriceCents === "number" &&
    Number.isInteger(input.purchasePriceCents) &&
    input.purchasePriceCents > 0
      ? input.purchasePriceCents
      : null;

  if (purchasePriceCents === null) {
    await db.listingSupplierDetail.updateMany({
      where: { productId: product.id },
      data: { purchasePriceCents: null },
    });
  } else {
    await db.listingSupplierDetail.upsert({
      where: { productId: product.id },
      create: { productId: product.id, purchasePriceCents },
      update: { purchasePriceCents },
    });
  }

  await logAuditEvent({
    action: "listing.supplier_price_updated",
    actorId: input.actor.userId,
    targetType: "product",
    targetId: product.id,
    // Amounts are deliberately absent: audit metadata must never carry
    // supplier costs (see the rules on AuditAction in audit-service.ts).
    metadata: { cleared: purchasePriceCents === null },
  }).catch(() => undefined);

  return { productId: product.id, purchasePriceCents };
}

export type RequestState = "not_applicable" | "confirmed" | "requested" | "already_requested";

/**
 * A buyer asks the seller to confirm supplier availability before payment.
 * Idempotent per (product, buyer): a second request returns the existing
 * PENDING row instead of spamming the seller. The request itself never
 * unlocks checkout — only the seller's confirmation does.
 */
export async function requestStockConfirmation(
  db: InventoryStore,
  input: { productId: string; buyerId: string }
): Promise<{ state: RequestState; requestedAt: Date | null }> {
  const product = await db.product.findUnique({
    where: { id: input.productId },
    select: PRODUCT_AUTH_SELECT,
  });
  if (!product || product.status !== "ACTIVE") {
    throw new InventoryServiceError("That listing is no longer available.", "not_found");
  }
  if (!isSupplierStock(product.inventorySource) || !isQuantityUnknown(product)) {
    throw new InventoryServiceError(
      "This listing does not need an availability confirmation.",
      "not_applicable"
    );
  }

  const existing = await db.stockConfirmationRequest.findFirst({
    where: { productId: product.id, buyerId: input.buyerId, status: "PENDING" },
    select: { requestedAt: true },
  });
  if (existing) {
    return { state: "already_requested", requestedAt: existing.requestedAt };
  }

  const row = await db.stockConfirmationRequest.create({
    data: { productId: product.id, buyerId: input.buyerId },
    select: { requestedAt: true },
  });

  // The seller learns through their notification centre — the request never
  // carries the buyer's identity beyond the row itself.
  await notifyUser({
    userId: product.ownerId,
    type: "STOCK_CONFIRMATION",
    title: "Availability confirmation requested",
    body: `A buyer needs confirmed stock for "${product.title}" before payment.`,
    linkUrl: productDetailPath(product.slug),
  }).catch(() => undefined);

  return { state: "requested", requestedAt: row.requestedAt };
}
