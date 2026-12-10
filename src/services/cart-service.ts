import "server-only";
import { isDemoListing, NON_DEMO_LISTING } from "@/lib/catalog/demo-listings";
import {
  availabilityLabel,
  isPurchasableAvailability,
  isQuantityUnknown,
  requiresStockConfirmation,
} from "@/lib/inventory/supplier-stock";

import type { ListingAvailability, Prisma, PrismaClient } from "@prisma/client";
import type { InventorySource } from "@prisma/client";
import { getUnitPriceCents } from "@/lib/pricing/product-price-tiers";

/**
 * Buyer cart — server-side domain logic.
 *
 * ─── Identity ───────────────────────────────────────────────────────────────
 * Every function takes the `userId` of the *authenticated application user*.
 * Callers must derive it from the server session (never from the request
 * body), and every query below additionally scopes by that `userId`, so one
 * buyer can only ever read or mutate their own `cart_items` rows even if a
 * caller passes the wrong id by mistake. There is no `sellerId`, price, or
 * ownership field anywhere in a cart input: prices come from the `products`
 * row at read time, never from the client.
 *
 * ─── Validation ─────────────────────────────────────────────────────────────
 * The product must exist and be `ACTIVE`; a quantity must be an integer
 * within [1, stock]. Inventory is `products.quantity` — the seller's listed
 * stock — and the cart refuses to hold more than that so checkout can't be
 * used to reserve units the seller never had.
 *
 * Supplier-sourced listings (`inventorySource: SUPPLIER_STOCK`) follow the
 * rules in `src/lib/inventory/supplier-stock.ts`: a KNOWN supplier count is
 * capped exactly like own stock; an UNKNOWN count (quantity 0) carries no
 * numeric cap — it is gated by the seller-confirmed availability instead and
 * shows availability, not a remaining count. Lines that need an availability
 * confirmation stay in the cart (they're purchasable later) and are flagged
 * `requiresStockConfirmation` so the UI can ask the seller to confirm before
 * payment. Rejections throw {@link CartError} with user-safe copy; unexpected
 * failures propagate untouched so callers can log them rather than flattening
 * every failure into "invalid input".
 *
 * ─── Store injection ────────────────────────────────────────────────────────
 * The same dependency-injection shape `account-provisioning.ts` uses: callers
 * pass a Prisma handle (`prisma` in production, an in-memory fake in tests),
 * which is what makes the ownership rules unit-testable without a database.
 */

export type CartErrorCode = "not_found" | "invalid" | "unavailable";

/** A user-fixable cart problem, with copy that is safe to show in the UI. */
export class CartError extends Error {
  readonly code: CartErrorCode;

  constructor(message: string, code: CartErrorCode = "invalid") {
    super(message);
    this.name = "CartError";
    this.code = code;
  }
}

/** The Prisma handles cart operations need. */
export type CartStore = Pick<
  PrismaClient,
  "cartItem" | "product" | "stockConfirmationRequest"
>;

/** Only the fields needed to calculate and render this buyer's cart. */
const CART_SELECT = {
  id: true,
  productId: true,
  quantity: true,
  product: {
    select: {
      title: true,
      slug: true,
      priceCents: true,
      priceTiers: { orderBy: { minQuantity: "asc" }, select: { minQuantity: true, unitPriceCents: true } },
      status: true,
      quantity: true,
      inventorySource: true,
      stockAvailability: true,
      stockConfirmedAt: true,
      images: { orderBy: { sortOrder: "asc" }, take: 1, select: { url: true } },
      // The public seller identifier groups lines into separate orders in the UI.
      seller: { select: { id: true, businessName: true } },
    },
  },
} satisfies Prisma.CartItemSelect;

type CartItemWithProduct = Prisma.CartItemGetPayload<{ select: typeof CART_SELECT }>;

export type CartLine = {
  id: string;
  productId: string;
  quantity: number;
  unitPriceCents: number;
  lineTotalCents: number;
  /** False when the listing left the marketplace while it sat in the cart. */
  isAvailable: boolean;
  /** Units the seller still has; the cap for any quantity change. 0 when the
   *  exact supplier count is unknown — see `quantityUnknown`. */
  stockAvailable: number;
  inventorySource: InventorySource;
  /** Supplier listing with no exact count: never cap by stock, never display
   *  a remaining quantity — availability replaces it. */
  quantityUnknown: boolean;
  /** Public availability state for supplier stock (null for own stock). */
  stockAvailability: ListingAvailability | null;
  /** Convenience label ("In stock", …) for supplier lines; null for own stock. */
  availabilityLabel: string | null;
  /** Unknown-count supplier stock whose 48h confirmation is missing/expired:
   *  checkout is blocked until the seller confirms. */
  requiresStockConfirmation: boolean;
  /** This buyer already asked the seller to confirm — show "requested" state. */
  confirmationRequested: boolean;
  product: {
    title: string;
    slug: string;
    images: Array<{ url: string }>;
    seller: { id: string; businessName: string };
  };
};

export type CartView = {
  items: CartLine[];
  /** All rows in the cart, including unavailable ones. */
  itemCount: number;
  /** Sum of the available lines only — what checkout would charge today. */
  subtotalCents: number;
  /** Lines whose listing is no longer purchasable; the UI must surface these. */
  unavailableCount: number;
};

export type CartSummary = {
  itemCount: number;
  subtotalCents: number;
};

/** Hard cap per cart line — mirrors the listing form's `quantity` ceiling. */
const MAX_CART_QUANTITY = 9999;

function assertQuantity(quantity: number): void {
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_CART_QUANTITY) {
    throw new CartError("Enter a valid quantity (at least 1).");
  }
}

/**
 * Loads a buyer's cart with product context.
 *
 * Priced from the *current* `products` rows, so a price change made after an
 * item was added is reflected immediately — the cart never caches a price.
 */
export async function getCart(db: CartStore, userId: string): Promise<CartView> {
  const rows = await db.cartItem.findMany({
    where: { userId },
    orderBy: { createdAt: "asc" },
    select: CART_SELECT,
  });

  // Which of these lines the buyer has already asked the seller to confirm.
  // One extra query instead of a per-line round trip; an empty cart skips it.
  const pendingConfirmationProductIds = new Set<string>(
    rows.length
      ? (
          await db.stockConfirmationRequest.findMany({
            where: {
              buyerId: userId,
              status: "PENDING",
              productId: { in: rows.map((row) => row.productId) },
            },
            select: { productId: true },
          })
        ).map((row) => row.productId)
      : []
  );

  const items: CartLine[] = rows.map((row: CartItemWithProduct) => {
    const supplierStock = row.product.inventorySource === "SUPPLIER_STOCK";
    const quantityUnknown = isQuantityUnknown(row.product);
    const availabilityOk = isPurchasableAvailability(row.product.stockAvailability);
    // Own stock: the classic exact-count cap. Supplier stock: the same cap
    // when a real count is known; no count cap at all when unknown — that
    // line is gated by availability + seller confirmation instead, and must
    // never be clamped against a fabricated number.
    const isAvailable =
      row.product.status === "ACTIVE" &&
      !isDemoListing(row.product.slug) &&
      (supplierStock ? availabilityOk && (quantityUnknown || row.quantity <= row.product.quantity) : row.quantity <= row.product.quantity);
    const needsConfirmation = requiresStockConfirmation({
      inventorySource: row.product.inventorySource,
      quantity: row.product.quantity,
      stockAvailability: row.product.stockAvailability,
      stockConfirmedAt: row.product.stockConfirmedAt,
    });
    return {
      id: row.id,
      productId: row.productId,
      quantity: row.quantity,
      unitPriceCents: getUnitPriceCents(row.product.priceCents, row.product.priceTiers ?? [], row.quantity),
      lineTotalCents: isAvailable ? getUnitPriceCents(row.product.priceCents, row.product.priceTiers ?? [], row.quantity) * row.quantity : 0,
      isAvailable,
      stockAvailable: quantityUnknown ? 0 : Math.max(0, row.product.quantity),
      inventorySource: row.product.inventorySource,
      quantityUnknown,
      stockAvailability: supplierStock ? row.product.stockAvailability : null,
      availabilityLabel: supplierStock ? availabilityLabel(row.product.stockAvailability) : null,
      requiresStockConfirmation: needsConfirmation,
      confirmationRequested: needsConfirmation && pendingConfirmationProductIds.has(row.productId),
      product: {
        title: row.product.title,
        slug: row.product.slug,
        images: row.product.images.map((image) => ({ url: image.url })),
        seller: { id: row.product.seller.id, businessName: row.product.seller.businessName },
      },
    };
  });

  return {
    items,
    itemCount: items.length,
    subtotalCents: items.reduce((sum, line) => sum + line.lineTotalCents, 0),
    unavailableCount: items.filter((line) => !line.isAvailable).length,
  };
}

/** Lightweight projection for dashboards and navigation badges. */
export async function getCartSummary(db: CartStore, userId: string): Promise<CartSummary> {
  const rows = await db.cartItem.findMany({
    where: { userId, product: { status: "ACTIVE", ...NON_DEMO_LISTING } },
    select: {
      quantity: true,
      product: { select: { priceCents: true, priceTiers: { orderBy: { minQuantity: "asc" }, select: { minQuantity: true, unitPriceCents: true } } } },
    },
  });

  return {
    itemCount: rows.length,
    subtotalCents: rows.reduce(
      (sum, row: { quantity: number; product: { priceCents: number; priceTiers?: Array<{ minQuantity: number; unitPriceCents: number }> } }) =>
        sum + row.quantity * getUnitPriceCents(row.product.priceCents, row.product.priceTiers ?? [], row.quantity),
      0
    ),
  };
}

/** Fetches the purchasable listing behind a cart operation. */
async function requireActiveProduct(db: CartStore, productId: string) {
  const product = await db.product.findUnique({
    where: {
      id: productId,
    },
    select: {
      id: true,
      slug: true,
      status: true,
      quantity: true,
      priceCents: true,
      title: true,
      inventorySource: true,
      stockAvailability: true,
      stockConfirmedAt: true,
    },
  });
  if (!product) {
    throw new CartError("That listing no longer exists.", "not_found");
  }
  if (product.status !== "ACTIVE" || isDemoListing(product.slug)) {
    throw new CartError(`"${product.title}" is no longer available.`, "unavailable");
  }
  // Supplier stock that the seller has marked (or left) out of stock can
  // never enter a cart, no matter what quantity the buyer asks for.
  if (
    product.inventorySource === "SUPPLIER_STOCK" &&
    !isPurchasableAvailability(product.stockAvailability)
  ) {
    throw new CartError(`"${product.title}" is out of stock.`, "unavailable");
  }
  return product;
}

/**
 * The per-line quantity cap for a listing: exact for own stock and for
 * supplier listings whose count is known; absent (returns null) when a
 * supplier listing's exact count is unknown — that line is gated by
 * availability and the seller's confirmation instead of a number.
 */
function quantityCap(product: {
  inventorySource: InventorySource;
  quantity: number;
  stockAvailability?: ListingAvailability | null;
}): number | null {
  if (isQuantityUnknown(product)) return null;
  return Math.max(0, product.quantity);
}

/**
 * Adds `quantity` units of a listing to the buyer's cart, creating the row
 * when it is the first add. A second add *sums* into the existing row and is
 * validated against stock in one step, so two adds can never overshoot what
 * the seller listed.
 */
export async function addToCart(
  db: CartStore,
  userId: string,
  productId: string,
  quantity = 1
): Promise<CartView> {
  assertQuantity(quantity);
  const product = await requireActiveProduct(db, productId);

  const existing = await db.cartItem.findUnique({
    where: { userId_productId: { userId, productId } },
    select: { id: true, quantity: true },
  });

  const nextQuantity = (existing?.quantity ?? 0) + quantity;
  const cap = quantityCap(product);
  if (cap !== null && nextQuantity > cap) {
    throw new CartError(
      `Only ${cap} left in stock for "${product.title}".`,
      "unavailable"
    );
  }

  if (existing) {
    await db.cartItem.update({
      where: { id: existing.id },
      data: { quantity: nextQuantity },
    });
  } else {
    try {
      await db.cartItem.create({ data: { userId, productId, quantity } });
    } catch (error) {
      // Lost a first-add race: a concurrent request created this buyer's row
      // between our read and our write. The (userId, productId) unique index
      // guarantees there is exactly one row — merge into it the same way the
      // existing-row path would, instead of surfacing a raw constraint error.
      if (!isUniqueViolation(error)) throw error;
      const raced = await db.cartItem.findUnique({
        where: { userId_productId: { userId, productId } },
        select: { id: true, quantity: true },
      });
      if (!raced) throw error;
      const merged = raced.quantity + quantity;
      if (cap !== null && merged > cap) {
        throw new CartError(
          `Only ${cap} left in stock for "${product.title}".`,
          "unavailable"
        );
      }
      await db.cartItem.update({ where: { id: raced.id }, data: { quantity: merged } });
    }
  }

  return getCart(db, userId);
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "P2002"
  );
}

/**
 * Sets an existing line to an absolute quantity. Stock and availability are
 * re-validated against the *current* product row — a listing that sold out or
 * was deactivated while the cart sat open still cannot be bumped up.
 */
export async function updateCartItem(
  db: CartStore,
  userId: string,
  productId: string,
  quantity: number
): Promise<CartView> {
  assertQuantity(quantity);
  const product = await requireActiveProduct(db, productId);

  const existing = await db.cartItem.findUnique({
    where: { userId_productId: { userId, productId } },
    select: { id: true },
  });
  if (!existing) {
    throw new CartError("That item is not in your cart.", "not_found");
  }

  const cap = quantityCap(product);
  if (cap !== null && quantity > cap) {
    throw new CartError(
      `Only ${cap} left in stock for "${product.title}".`,
      "unavailable"
    );
  }

  await db.cartItem.update({ where: { id: existing.id }, data: { quantity } });
  return getCart(db, userId);
}

/**
 * Removes one line. Deliberately tolerant of a missing row (idempotent) and
 * does not require the product to still be active — a buyer must always be
 * able to clear an unavailable item from their cart.
 */
export async function removeFromCart(
  db: CartStore,
  userId: string,
  productId: string
): Promise<CartView> {
  await db.cartItem.deleteMany({ where: { userId, productId } });
  return getCart(db, userId);
}
