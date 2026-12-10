import "server-only";
import { isDemoListing } from "@/lib/catalog/demo-listings";
import { classifySupplierAvailability } from "@/lib/dropshipping/availability";
import {
  isPurchasableAvailability,
  isQuantityUnknown,
  requiresStockConfirmation,
} from "@/lib/inventory/supplier-stock";
import { estimateCountyDelivery } from "./delivery-pricing";

import { customAlphabet } from "nanoid";
import type { OrderStatus, Prisma, PrismaClient } from "@prisma/client";
import { getUnitPriceCents } from "@/lib/pricing/product-price-tiers";

/**
 * Orders — the buyer → cart → order → order-items → seller foundation.
 *
 * ─── What this phase does and deliberately does NOT do ──────────────────────
 * `checkoutCart()` turns a buyer's cart into one `Order` per seller (the
 * schema's documented shape — `Order.sellerId` is denormalized and NOT
 * nullable, so a multi-seller cart must split, not relax the constraint).
 * Orders are created `PENDING` and nothing here moves money: payment
 * collection is the future `Payment`/`PaymentEvent` boundary the schema and
 * `backend/` already model. No test, fixture, or UI in this phase may present
 * a `PENDING` order as paid.
 *
 * ─── Money is never client-supplied ─────────────────────────────────────────
 * Unit prices are read from the `products` row *inside* the checkout
 * transaction, inventory is decremented through a guarded `updateMany` (a
 * listing that went inactive or sold out mid-checkout fails the guard, rolls
 * the whole transaction back, and surfaces a user-safe error), and totals are
 * recomputed server-side. A request body contributes exactly one thing: the
 * caller's identity.
 *
 * ─── Ownership ──────────────────────────────────────────────────────────────
 * Every read is scoped by the *authenticated application user id* resolved by
 * the caller from the session. Buyer lookups filter `buyerId = userId`;
 * seller lookups re-resolve the caller's own `sellers` row first, then filter
 * `sellerId = <that row>` — an order id alone never grants access, so a
 * buyer poking at another buyer's order (or a seller at another seller's)
 * gets `null`, which the routes translate to 404.
 *
 * ─── Store injection ────────────────────────────────────────────────────────
 * Same DI shape as `account-provisioning.ts`: callers pass a Prisma handle so
 * the authorization rules are unit-testable against an in-memory fake.
 */

export type OrderErrorCode =
  | "empty_cart"
  | "unavailable"
  | "not_found"
  | "no_seller_profile"
  /** Unknown-count supplier stock whose 48h confirmation is missing/expired:
   *  the buyer must request availability confirmation before payment. */
  | "confirmation_required";

/** A user-fixable checkout/order problem, with copy safe to show in the UI. */
export class OrderError extends Error {
  readonly code: OrderErrorCode;

  constructor(message: string, code: OrderErrorCode) {
    super(message);
    this.name = "OrderError";
    this.code = code;
  }
}

export type OrderStore = Pick<
  PrismaClient,
  "cartItem" | "product" | "order" | "orderItem" | "seller" | "profile"
>;

export type TransactionalOrderStore = Pick<PrismaClient, "$transaction">;

/**
 * Human-facing order number, matching the `MH-…` convention the payment
 * layer already expects (`Payment.customer_reference` echoes it back from the
 * processor — see backend/app/models/payment.py). Ambiguous characters (0/O,
 * 1/I) are excluded so a number quoted over the phone can't be mistyped into
 * another order. Collisions are retried against the unique index.
 */
const orderNumber = customAlphabet("23456789ABCDEFGHJKLMNPQRSTUVWXYZ", 8);

function nextOrderNumber(): string {
  return `MH-${orderNumber()}`;
}

/** Explicit, audience-specific order projections. Internal fulfilment data and
 * supplier snapshots remain available to trusted checkout/fulfilment services,
 * but are never included in buyer or seller order views. */
const ORDER_BASE_SELECT = {
  id: true,
  orderNumber: true,
  status: true,
  subtotalCents: true,
  totalCents: true,
  deliveryCounty: true,
  deliveryAddress: true,
  deliveredAt: true,
  inspectionEndsAt: true,
  shipment: {
    select: {
      carrierName: true,
      trackingNumber: true,
      trackingUrl: true,
      status: true,
      dispatchedAt: true,
      deliveredAt: true,
    },
  },
  createdAt: true,
  items: {
    select: {
      id: true,
      productId: true,
      quantity: true,
      unitPriceCents: true,
      totalCents: true,
      product: {
        select: {
          title: true,
          slug: true,
          condition: true,
          images: { orderBy: { sortOrder: "asc" }, take: 1, select: { url: true } },
        },
      },
    },
  },
} satisfies Prisma.OrderSelect;

const BUYER_ORDER_SELECT = {
  ...ORDER_BASE_SELECT,
  seller: { select: { businessName: true, slug: true, verificationStatus: true } },
} satisfies Prisma.OrderSelect;

const SELLER_ORDER_SELECT = {
  ...ORDER_BASE_SELECT,
  sellerId: true,
  // The seller needs the buyer's name and delivery details for fulfilment.
  buyer: { select: { profile: { select: { fullName: true } } } },
  // Latest payment attempt only: status + provider, never payer details or
  // raw callback payloads.
  payments: {
    orderBy: { createdAt: "desc" },
    take: 1,
    select: { status: true, provider: true },
  },
} satisfies Prisma.OrderSelect;

type OrderBaseRow = Prisma.OrderGetPayload<{ select: typeof ORDER_BASE_SELECT }>;
type BuyerOrderRow = Prisma.OrderGetPayload<{ select: typeof BUYER_ORDER_SELECT }>;
type SellerOrderRow = Prisma.OrderGetPayload<{ select: typeof SELLER_ORDER_SELECT }>;

function orderFields(order: OrderBaseRow) {
  return {
    id: order.id,
    orderNumber: order.orderNumber,
    status: order.status,
    subtotalCents: order.subtotalCents,
    totalCents: order.totalCents,
    deliveryCounty: order.deliveryCounty,
    deliveryAddress: order.deliveryAddress,
    deliveredAt: order.deliveredAt,
    inspectionEndsAt: order.inspectionEndsAt,
    shipment: order.shipment
      ? {
          carrierName: order.shipment.carrierName,
          trackingNumber: order.shipment.trackingNumber,
          trackingUrl: order.shipment.trackingUrl,
          status: order.shipment.status,
          dispatchedAt: order.shipment.dispatchedAt,
          deliveredAt: order.shipment.deliveredAt,
        }
      : null,
    createdAt: order.createdAt,
    items: order.items.map((item) => ({
      id: item.id,
      productId: item.productId,
      quantity: item.quantity,
      unitPriceCents: item.unitPriceCents,
      totalCents: item.totalCents,
      product: {
        title: item.product.title,
        slug: item.product.slug,
        condition: item.product.condition,
        images: item.product.images.map((image) => ({ url: image.url })),
      },
    })),
  };
}

function toBuyerOrder(order: BuyerOrderRow) {
  return {
    ...orderFields(order),
    seller: {
      businessName: order.seller.businessName,
      slug: order.seller.slug,
      verificationStatus: order.seller.verificationStatus,
    },
  };
}

function toSellerOrder(order: SellerOrderRow) {
  return {
    ...orderFields(order),
    sellerId: order.sellerId,
    buyer: { profile: order.buyer.profile ? { fullName: order.buyer.profile.fullName } : null },
    payment: order.payments?.[0]
      ? { status: order.payments[0].status, provider: order.payments[0].provider }
      : null,
  };
}

export type BuyerOrder = ReturnType<typeof toBuyerOrder>;
export type SellerOrder = ReturnType<typeof toSellerOrder>;

type CheckoutItem = {
  productId: string;
  quantity: number;
};

export type CheckoutResult = {
  orders: Array<{
    id: string;
    orderNumber: string;
    sellerId: string;
    status: OrderStatus;
    subtotalCents: number;
    totalCents: number;
    deliveryFeeCents: number;
    deliveryFeeStatus: string;
  }>;
};

/**
 * Converts the caller's cart into PENDING orders — one per seller — then
 * clears the cart, all inside a single transaction.
 *
 * Per-item guards run *inside* the transaction:
 *  0. the cart rows are claimed first (conditional UPDATE + count assert) so
 *     a concurrent checkout of the same cart can only ever win once;
 *  1. `updateMany({ id, status: 'ACTIVE', quantity >= n })` — the row count is
 *     the assertion; a zero count means the listing changed under us and
 *     rolls everything back;
 *  2. the unit price is re-read after the guard, so the order records the
 *     price the seller had at commit time, not the one seen before the
 *     transaction opened.
 */
export type CheckoutDeliveryDetails = {
  county: string;
  address: string;
};

export async function checkoutCart(
  db: OrderStore & TransactionalOrderStore,
  userId: string,
  delivery?: CheckoutDeliveryDetails
): Promise<CheckoutResult> {
  const cartRows = await db.cartItem.findMany({
    where: { userId },
    select: { productId: true, quantity: true },
  });

  if (cartRows.length === 0) {
    throw new OrderError("Your cart is empty.", "empty_cart");
  }

  // Where a county tariff is configured, apply it once per seller order.
  // Otherwise delivery is explicitly arranged separately (never invent a fee).
  let deliveryFeeCents = 0;
  if (delivery && process.env.MALIHUB_DELIVERY_COUNTY_RATES_JSON) {
    try { deliveryFeeCents = estimateCountyDelivery(delivery.county).feeCents; }
    catch (error) { throw new OrderError(error instanceof Error ? error.message : "Delivery is unavailable.", "unavailable"); }
  }

  for (const row of cartRows) {
    if (!Number.isInteger(row.quantity) || row.quantity < 1) {
      throw new OrderError("Your cart contains an invalid quantity.", "unavailable");
    }
  }

  const productIds = cartRows.map((row) => row.productId);
  const products = await db.product.findMany({
    where: { id: { in: productIds } },
    select: {
      id: true,
      sellerId: true,
      status: true,
      slug: true,
      quantity: true,
      title: true,
      inventorySource: true,
      stockAvailability: true,
      stockConfirmedAt: true,
      supplierProductId: true,
      supplierProduct: { select: { title: true, sku: true } },
    },
  });
  const byId = new Map<string, (typeof products)[number]>(
    products.map((p) => [p.id, p])
  );

  for (const row of cartRows) {
    const product = byId.get(row.productId);
    if (!product) {
      throw new OrderError("A listing in your cart no longer exists.", "unavailable");
    }
    if (product.status !== "ACTIVE" || isDemoListing(product.slug)) {
      throw new OrderError(`"${product.title}" is no longer available.`, "unavailable");
    }
    if (product.inventorySource === "SUPPLIER_STOCK") {
      // Availability, not a fabricated count, decides purchasability.
      if (!isPurchasableAvailability(product.stockAvailability)) {
        throw new OrderError(`"${product.title}" is out of stock.`, "unavailable");
      }
      if (
        isQuantityUnknown(product) &&
        requiresStockConfirmation({
          inventorySource: product.inventorySource,
          quantity: product.quantity,
          stockAvailability: product.stockAvailability,
          stockConfirmedAt: product.stockConfirmedAt,
        })
      ) {
        throw new OrderError(
          `"${product.title}" needs availability confirmed by the seller before payment. Request confirmation and try again.`,
          "confirmation_required"
        );
      }
      // Known supplier count: capped exactly like own stock. Unknown count:
      // no numeric cap (there is no number to cap against) — the confirmation
      // gate above is the protection.
      if (!isQuantityUnknown(product) && row.quantity > product.quantity) {
        throw new OrderError(
          `Only ${product.quantity} left in stock for "${product.title}".`,
          "unavailable"
        );
      }
      continue;
    }
    if (row.quantity > product.quantity) {
      throw new OrderError(
        `Only ${product.quantity} left in stock for "${product.title}".`,
        "unavailable"
      );
    }
  }

  const runCheckout = () =>
    db.$transaction(async (tx) => {
      // ── Claim the cart ────────────────────────────────────────────────────
      // The buyer's cart rows are a single-use token. This conditional
      // UPDATE both takes a row lock on every checked-out line and asserts
      // the lines still exist, BEFORE any stock moves. A second checkout of
      // the same cart — double-click, second tab, replayed POST — blocks on
      // these locks, then fails the count check once the winner has deleted
      // the rows, and rolls back with nothing created. Without this, two
      // overlapping checkouts whose stock guards both pass (stock > needed)
      // would each commit a full set of orders and decrement stock twice.
      const claimed = await tx.cartItem.updateMany({
        where: { userId, productId: { in: productIds } },
        data: { updatedAt: new Date() },
      });
      if (claimed.count !== cartRows.length) {
        throw new OrderError(
          "Your cart changed while we were checking out. Please review it and try again.",
          "unavailable"
        );
      }

      // Quantities re-read under the claim: charge what the cart holds at
      // commit time, not what the advisory pre-transaction read saw. Sorted
      // by productId so every checkout touches product rows in the same
      // order — opposite lock sequences between two buyers sharing listings
      // can otherwise deadlock one of them (Postgres would abort one tx; the
      // rollback would be safe but the buyer would see an opaque failure).
      const freshRows = await tx.cartItem.findMany({
        where: { userId, productId: { in: productIds } },
        orderBy: { productId: "asc" },
        select: { productId: true, quantity: true },
      });

      for (const row of freshRows) {
        if (!Number.isInteger(row.quantity) || row.quantity < 1) {
          throw new OrderError("Your cart contains an invalid quantity.", "unavailable");
        }
      }

      // One order per seller — see the module comment for why this splits
      // instead of relaxing Order.sellerId.
      const bySeller = new Map<string, CheckoutItem[]>();
      for (const row of freshRows) {
        const sellerId = byId.get(row.productId)!.sellerId;
        const group = bySeller.get(sellerId) ?? [];
        group.push({ productId: row.productId, quantity: row.quantity });
        bySeller.set(sellerId, group);
      }

      const created: CheckoutResult["orders"] = [];

      for (const [sellerId, items] of bySeller) {
        let subtotalCents = 0;
        const itemData: Array<{
          productId: string;
          quantity: number;
          unitPriceCents: number;
          totalCents: number;
          supplierProductId: string | null;
          supplierProductTitle: string | null;
          supplierSku: string | null;
        }> = [];

        for (const item of items) {
          const preMeta = byId.get(item.productId)!;
          const preUnknownSupplier =
            preMeta.inventorySource === "SUPPLIER_STOCK" && preMeta.quantity <= 0;

          if (preUnknownSupplier) {
            // Unknown-count supplier stock holds no number to decrement, but
            // the row still needs a claim: this conditional UPDATE locks it
            // and asserts it is still ACTIVE + still unknown-count, so a
            // concurrent deactivation, conversion or restock-with-a-real-count
            // aborts this checkout instead of slipping through unguarded.
            const claimed = await tx.product.updateMany({
              where: {
                id: item.productId,
                status: "ACTIVE",
                inventorySource: "SUPPLIER_STOCK",
                quantity: { lte: 0 },
              },
              data: { updatedAt: new Date() },
            });
            if (claimed.count !== 1) {
              const current = await tx.product.findUnique({
                where: { id: item.productId },
                select: { title: true },
              });
              throw new OrderError(
                current
                  ? `"${current.title}" changed before checkout could finish. Please review your cart and try again.`
                  : "A listing in your cart is no longer available.",
                "unavailable"
              );
            }
          } else {
            // Own stock and KNOWN-count supplier stock share the same guarded
            // decrement: the row count IS the assertion, and a zero count
            // means the listing changed under us and rolls everything back.
            const guarded = await tx.product.updateMany({
              where: { id: item.productId, status: "ACTIVE", quantity: { gte: item.quantity } },
              data: { quantity: { decrement: item.quantity } },
            });
            if (guarded.count !== 1) {
              const current = await tx.product.findUnique({
                where: { id: item.productId },
                select: { title: true },
              });
              throw new OrderError(
                current
                  ? `"${current.title}" sold out or was deactivated before checkout could finish.`
                  : "A listing in your cart is no longer available.",
                "unavailable"
              );
            }
          }

          const fresh = await tx.product.findUnique({
            where: { id: item.productId },
            select: {
              slug: true,
              status: true,
              quantity: true,
              priceCents: true,
              priceTiers: { orderBy: { minQuantity: "asc" }, select: { minQuantity: true, unitPriceCents: true } },
              inventorySource: true,
              stockAvailability: true,
              stockConfirmedAt: true,
              supplierProductId: true,
              supplierProduct: { select: { title: true, sku: true, approvalStatus: true, isActive: true, stockStatus: true, availableQuantity: true, stockVerifiedAt: true, lastSyncedAt: true, supplier: { select: { status: true } } } },
            },
          });
          if (!fresh) throw new OrderError("A listing in your cart no longer exists.", "unavailable");

          if (isDemoListing(fresh.slug)) throw new OrderError("Demo products cannot be purchased.", "unavailable");
          if (fresh.inventorySource === "SUPPLIER_STOCK") {
            // Re-asserted under the row lock the claim/guard above took.
            if (!isPurchasableAvailability(fresh.stockAvailability)) {
              throw new OrderError(`"${preMeta.title}" is out of stock.`, "unavailable");
            }
            if (preUnknownSupplier) {
              // Exact supplier count unknown: NO quantity was decremented and
              // none ever will be — availability, not a purchase, moves this
              // listing. Fresh confirmation is re-checked here (not just
              // pre-transaction) so an expired snapshot cannot slip through.
              if (
                requiresStockConfirmation({
                  inventorySource: fresh.inventorySource,
                  quantity: fresh.quantity,
                  stockAvailability: fresh.stockAvailability,
                  stockConfirmedAt: fresh.stockConfirmedAt,
                })
              ) {
                throw new OrderError(
                  `"${preMeta.title}" needs availability confirmed by the seller before payment.`,
                  "confirmation_required"
                );
              }
            } else if (fresh.quantity <= 0) {
              // Known supplier count exhausted by THIS order (we decremented
              // it above): availability follows the real, confirmed stock to
              // OUT_OF_STOCK. The unknown-count path never reaches this
              // branch, so unknown supplier stock can't be sold out by a
              // single purchase.
              await tx.product.update({
                where: { id: item.productId },
                data: { stockAvailability: "OUT_OF_STOCK" },
                select: { id: true },
              });
            }
          } else if (fresh.supplierProductId) {
            const supplier = fresh.supplierProduct;
            if (!supplier) throw new OrderError("Supplier availability could not be confirmed.", "unavailable");
            const availability = classifySupplierAvailability({
              supplierStatus: supplier.supplier.status,
              approvalStatus: supplier.approvalStatus,
              isActive: supplier.isActive,
              stockStatus: supplier.stockStatus,
              availableQuantity: supplier.availableQuantity,
              stockVerifiedAt: supplier.stockVerifiedAt,
              lastSyncedAt: supplier.lastSyncedAt,
              maxAgeHours: 48,
            });
            if (!["AVAILABLE", "LIMITED"].includes(availability.level) || supplier.availableQuantity === null || supplier.availableQuantity < item.quantity) {
              throw new OrderError("Supplier stock needs confirmation before checkout. Please contact support.", "unavailable");
            }
          }
          const unitPriceCents = getUnitPriceCents(fresh.priceCents, fresh.priceTiers ?? [], item.quantity);
          const lineTotal = unitPriceCents * item.quantity;
          subtotalCents += lineTotal;
          // Snapshot the supplier source at checkout. A later supplier-product
          // removal or price change must not rewrite what the buyer ordered.
          itemData.push({
            productId: item.productId,
            quantity: item.quantity,
            unitPriceCents,
            totalCents: lineTotal,
            supplierProductId: fresh.supplierProductId,
            supplierProductTitle: fresh.supplierProduct?.title ?? null,
            supplierSku: fresh.supplierProduct?.sku ?? null,
          });
        }

        const order = await tx.order.create({
          data: {
            orderNumber: nextOrderNumber(),
            buyerId: userId,
            sellerId,
            status: "PENDING",
            subtotalCents,
            // Delivery is a server-calculated, buyer-accepted snapshot.
            // Platform/payment fees are handled separately by settlement.
            deliveryFeeCents,
            deliveryFeeStatus: process.env.MALIHUB_DELIVERY_COUNTY_RATES_JSON && delivery ? "CONFIRMED" : "ESTIMATED",
            totalCents: subtotalCents + deliveryFeeCents,
            ...(delivery
              ? { deliveryCounty: delivery.county, deliveryAddress: delivery.address }
              : {}),
            items: { create: itemData },
          },
          select: {
            id: true,
            orderNumber: true,
            sellerId: true,
            status: true,
            subtotalCents: true,
            totalCents: true,
            deliveryFeeCents: true,
            deliveryFeeStatus: true,
          },
        });
        created.push(order);
      }

      await tx.cartItem.deleteMany({
        where: { userId, productId: { in: productIds } },
      });

      return { orders: created };
    });

  // Order-number collisions are the only P2002 that can land here, and the
  // retry wraps the WHOLE transaction rather than looping inside it: on
  // Postgres a constraint violation aborts the transaction, so a retry from
  // within it can never succeed. The failed attempt has fully rolled back —
  // cart rows restored, stock untouched — so a fresh transaction re-claims
  // everything cleanly. Anything else is a real failure to rethrow.
  for (let attempt = 0; ; attempt++) {
    try {
      return await runCheckout();
    } catch (error) {
      if (attempt >= 2 || !isUniqueViolation(error)) throw error;
    }
  }
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "P2002"
  );
}

/** The caller's own orders, newest first. Scoped by `buyerId` — always. */
export async function listBuyerOrders(db: OrderStore, userId: string): Promise<BuyerOrder[]> {
  const orders = await db.order.findMany({
    where: { buyerId: userId },
    orderBy: { createdAt: "desc" },
    select: BUYER_ORDER_SELECT,
  });
  return orders.map(toBuyerOrder);
}

/**
 * One order, but only if it belongs to this buyer. Returning `null` for both
 * "does not exist" and "belongs to someone else" is deliberate: the routes
 * answer 404 either way, so an order id can't be probed for existence.
 */
export async function getBuyerOrder(
  db: OrderStore,
  userId: string,
  orderId: string
): Promise<BuyerOrder | null> {
  const order = await db.order.findFirst({
    where: { id: orderId, buyerId: userId },
    select: BUYER_ORDER_SELECT,
  });
  return order ? toBuyerOrder(order) : null;
}

/**
 * Resolves the caller's own `sellers` row — the scope every seller-side order
 * query is anchored to. `null` means "this account has no seller profile",
 * which admin-support accounts hitting seller screens without a row produce.
 */
export async function getSellerRowForUser(db: OrderStore, userId: string) {
  return db.seller.findUnique({
    where: { userId },
    select: { id: true, businessName: true, verificationStatus: true },
  });
}

/**
 * Orders containing this seller's listings, newest first. The seller scope is
 * re-derived from `userId` inside the service — a caller-supplied `sellerId`
 * is never accepted.
 */
export async function listSellerOrders(
  db: OrderStore,
  userId: string
): Promise<SellerOrder[] | null> {
  const seller = await getSellerRowForUser(db, userId);
  if (!seller) return null;

  const orders = await db.order.findMany({
    where: { sellerId: seller.id },
    orderBy: { createdAt: "desc" },
    select: SELLER_ORDER_SELECT,
  });
  return orders.map(toSellerOrder);
}

/** One order, visible only to the seller it belongs to. `null` otherwise. */
export async function getSellerOrder(
  db: OrderStore,
  userId: string,
  orderId: string
): Promise<SellerOrder | null> {
  const seller = await getSellerRowForUser(db, userId);
  if (!seller) return null;

  const order = await db.order.findFirst({
    where: { id: orderId, sellerId: seller.id },
    select: SELLER_ORDER_SELECT,
  });
  return order ? toSellerOrder(order) : null;
}

export type SalesSnapshot = {
  totalOrders: number;
  pendingOrders: number;
  /** Orders that reached a paid/fulfilling state (driven by the payment phase). */
  paidOrders: number;
  /** Gross collected on paid orders — stays 0 until payments actually run. */
  paidRevenueCents: number;
  unitsSold: number;
  activeListings: number;
  lowStockListings: number;
};

/**
 * Real aggregates for the seller sales screen — counts and sums over the
 * seller's own rows only. Deliberately computed from `orders`/`products`, so
 * the numbers move only when real rows exist; there is no placeholder value.
 */
export async function getSellerSalesSnapshot(db: OrderStore, userId: string): Promise<SalesSnapshot | null> {
  const seller = await getSellerRowForUser(db, userId);
  if (!seller) return null;

  const paidStatuses = ["PAID", "SHIPPED", "DELIVERED", "COMPLETED"] as const;

  const [totalOrders, pendingOrders, paidOrders, revenue, units, activeListings, lowStock] =
    await Promise.all([
      db.order.count({ where: { sellerId: seller.id, status: { not: "CANCELLED" } } }),
      db.order.count({ where: { sellerId: seller.id, status: "PENDING" } }),
      db.order.count({ where: { sellerId: seller.id, status: { in: [...paidStatuses] } } }),
      db.order.aggregate({
        where: { sellerId: seller.id, status: { in: [...paidStatuses] } },
        _sum: { totalCents: true },
      }),
      db.orderItem.aggregate({
        where: { order: { sellerId: seller.id, status: { not: "CANCELLED" } } },
        _sum: { quantity: true },
      }),
      db.product.count({ where: { sellerId: seller.id, status: "ACTIVE" } }),
      db.product.count({
        where: {
          sellerId: seller.id,
          status: "ACTIVE",
          // gte: 1 excludes supplier listings whose exact count is unknown
          // (stored as 0) — "unknown" is not the same as "running low".
          quantity: { gte: 1, lte: 3 },
        },
      }),
    ]);

  return {
    totalOrders,
    pendingOrders,
    paidOrders,
    paidRevenueCents: revenue._sum.totalCents ?? 0,
    unitsSold: units._sum.quantity ?? 0,
    activeListings,
    lowStockListings: lowStock,
  };
}
