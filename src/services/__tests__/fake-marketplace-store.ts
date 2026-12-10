import { randomUUID } from "node:crypto";
import { PrismaKnownError } from "./fake-account-store";
import type { CartStore } from "@/services/cart-service";
import type { OrderStore, TransactionalOrderStore } from "@/services/order-service";

/**
 * An in-memory stand-in for the slice of Prisma the cart, order and listing
 * services use — the same role `fake-account-store.ts` plays for account
 * provisioning.
 *
 * It mirrors the Postgres behaviour the production code depends on:
 *  - `update`/`findUniqueOrThrow` on a missing row throws Prisma's `P2025`;
 *  - `cart_items (user_id, product_id)` and `wishlists (user_id, product_id)`
 *    are UNIQUE, so a second insert raises `P2002`;
 *  - `orders.order_number` is UNIQUE — a collision raises `P2002` and the
 *    checkout retry loop must survive it;
 *  - `updateMany` returns the *count* of rows that matched the WHERE clause,
 *    which is exactly how checkout asserts "this listing is still ACTIVE with
 *    enough stock" inside the transaction;
 *  - a failed `$transaction` (callback form) rolls every write back.
 *
 * `include`/`select` arguments are honoured only insofar as the code under
 * test reads them: relations the services actually touch (product images,
 * seller business names, buyer profiles, order items) are attached, anything
 * else is returned as-is — extra fields are harmless, missing ones are not.
 *
 * The delegate signatures below are deliberately loose (not Prisma's generic
 * ones): the fake is never a real `PrismaClient`, and tests cast it through
 * `asCartStore`/`asOrderStore` at the service boundary.
 */

/** Prisma-ish argument bags arrive untyped; every method casts what it reads. */
type Args = Record<string, unknown>;

export type ProductRow = {
  id: string;
  sellerId: string;
  ownerId: string;
  categoryId: string;
  supplierProductId?: string | null;
  /** Defaults to OWN_STOCK — mirrors the schema default so pre-existing
   *  fixtures behave exactly like pre-existing rows. */
  inventorySource?: string;
  stockAvailability?: string | null;
  stockConfirmedAt?: Date | null;
  title: string;
  slug: string;
  description: string;
  priceCents: number;
  priceTiers?: Array<{ minQuantity: number; unitPriceCents: number }>;
  isNegotiable: boolean;
  condition: string;
  brand: string | null;
  quantity: number;
  contactPreference: string;
  county: string;
  subCounty: string | null;
  status: string;
  viewCount: number;
  favoriteCount: number;
  isFeatured: boolean;
  publishedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

export type SupplierRow = {
  id: string;
  name: string;
  slug: string;
  region: "KENYA" | "INTERNATIONAL";
  countryCode: string;
  status: "PENDING" | "APPROVED" | "REJECTED" | "SUSPENDED";
  contactEmail?: string | null;
  contactPhone?: string | null;
  websiteUrl?: string | null;
  notes?: string | null;
  approvedAt?: Date | null;
  legalName?: string | null;
  registrationNumber?: string | null;
  contactName?: string | null;
  physicalAddress?: string | null;
  verificationNotes?: string | null;
  statusChangedAt?: Date | null;
  statusReason?: string | null;
  deliveryCounties?: string[];
  dispatchEstimateMinDays?: number | null;
  dispatchEstimateMaxDays?: number | null;
  deliveryEstimateMinDays?: number | null;
  deliveryEstimateMaxDays?: number | null;
  returnTerms?: string | null;
  paymentTerms?: string | null;
  paymentResponsibility?: string;
  commercialTermsVerifiedAt?: Date | null;
  commercialTermsNote?: string | null;
  createdAt: Date;
  updatedAt: Date;
};

export type SupplierProductRow = {
  id: string;
  supplierId: string;
  externalProductId?: string | null;
  title: string;
  description?: string | null;
  sku?: string | null;
  sourceUrl?: string | null;
  imageUrl?: string | null;
  costMinor: number;
  currency: string;
  availableQuantity?: number | null;
  isActive: boolean;
  lastSyncedAt?: Date | null;
  deliveryChargeMinor?: number | null;
  approvalStatus?: string;
  submittedAt?: Date | null;
  reviewedAt?: Date | null;
  reviewedById?: string | null;
  reviewNote?: string | null;
  stockStatus?: string;
  stockVerifiedAt?: Date | null;
  verificationMethod?: string | null;
  costStatus?: string;
  costVerifiedAt?: Date | null;
  deliveryChargeVerifiedAt?: Date | null;
  manualRefreshRequired?: boolean;
  feedAdapterKey?: string | null;
  lastVerificationNote?: string | null;
  removedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

export type CartItemRow = {
  id: string;
  userId: string;
  productId: string;
  quantity: number;
  createdAt: Date;
  updatedAt: Date;
};

export type WishlistRow = { id: string; userId: string; productId: string; createdAt: Date };

export type SellerRow = {
  id: string;
  userId: string;
  businessName: string;
  slug: string;
  county: string;
  verificationStatus: string;
};

export type OrderRow = {
  id: string;
  orderNumber: string;
  buyerId: string;
  sellerId: string;
  status: string;
  subtotalCents: number;
  deliveryFeeCents?: number;
  deliveryFeeStatus?: string;
  totalCents: number;
  deliveredAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

export type OrderItemRow = {
  id: string;
  orderId: string;
  productId: string;
  quantity: number;
  unitPriceCents: number;
  totalCents: number;
  supplierProductId?: string | null;
  supplierProductTitle?: string | null;
  supplierSku?: string | null;
  createdAt: Date;
};

export type OrderShipmentRow = {
  id: string;
  orderId: string;
  carrierName: string;
  trackingNumber: string;
  trackingUrl: string | null;
  status: string;
  dispatchedAt: Date | null;
  deliveredAt: Date | null;
  deliveryNotes?: string | null;
};

/**
 * Mirrors `payments` (prisma/schema.prisma). Enum columns stay strings, as on
 * `OrderRow`; the uniques the table actually enforces —
 * `provider_transaction_id`, `provider_reference`, and
 * `(provider, provider_event_id)` on `payment_events` — raise P2002 here
 * exactly as Postgres would, because the payment service's idempotency and
 * race guarantees all hinge on those violations being observable.
 */
export type PaymentRow = {
  id: string;
  orderId: string;
  provider: string;
  method: string;
  status: string;
  amountCents: number;
  currency: string;
  providerTransactionId: string | null;
  providerReference: string | null;
  customerReference: string;
  payerReference: string | null;
  metadata: unknown;
  failureCode: string | null;
  failureReason: string | null;
  rawCallbackPayload: unknown;
  retryCount: number;
  paidAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

export type PaymentEventRow = {
  id: string;
  paymentId: string | null;
  provider: string;
  providerEventId: string;
  eventType: string;
  payloadHash: string;
  rawPayload: unknown;
  processingStatus: string;
  processedAt: Date | null;
  receivedAt: Date;
};

export type ProductImageRow = {
  id: string;
  productId: string;
  url: string;
  cloudinaryId: string;
  sortOrder: number;
  isPrimary: boolean;
};

export type ProductPriceTierRow = {
  id: string;
  productId: string;
  minQuantity: number;
  unitPriceCents: number;
};

export type CategoryRow = { id: string; name: string; slug: string };

export type ProfileRow = { userId: string; fullName: string; county: string | null };
export type UserRow = { id: string; email: string; role: string };
export type AuditLogRow = {
  id: string;
  action: string;
  actorId: string | null;
  actorEmail: string | null;
  targetType: string | null;
  targetId: string | null;
  metadata: unknown;
  ipAddress: string | null;
  createdAt: Date;
};
export type NotificationRow = {
  id: string;
  userId: string;
  type: string;
  channel: string;
  title: string;
  body: string;
  linkUrl: string | null;
  isRead: boolean;
  createdAt: Date;
};

export type Tables = {
  products: Map<string, ProductRow>;
  productImages: Map<string, ProductImageRow>;
  productPriceTiers: Map<string, ProductPriceTierRow>;
  categories: Map<string, CategoryRow>;
  cartItems: Map<string, CartItemRow>;
  wishlists: Map<string, WishlistRow>;
  orders: Map<string, OrderRow>;
  orderItems: Map<string, OrderItemRow>;
  orderShipments: Map<string, OrderShipmentRow>;
  payments: Map<string, PaymentRow>;
  paymentEvents: Map<string, PaymentEventRow>;
  sellers: Map<string, SellerRow>;
  profiles: Map<string, ProfileRow>;
  users: Map<string, UserRow>;
  auditLogs: Map<string, AuditLogRow>;
  notifications: Map<string, NotificationRow>;
  suppliers: Map<string, SupplierRow>;
  supplierProducts: Map<string, SupplierProductRow>;
  listingSupplierDetails: Map<string, ListingSupplierDetailRow>;
  stockConfirmationRequests: Map<string, StockConfirmationRequestRow>;
};

export type ListingSupplierDetailRow = {
  id: string;
  productId: string;
  supplierName: string | null;
  supplierContact: string | null;
  supplierReferenceCode: string | null;
  purchasePriceCents: number | null;
  currency: string;
  createdAt: Date;
  updatedAt: Date;
};

export type StockConfirmationRequestRow = {
  id: string;
  productId: string;
  buyerId: string;
  status: string;
  requestedAt: Date;
  resolvedAt: Date | null;
};

export type FakeMarketplaceStore = {
  tables: Tables;
  operations: string[];
  /** Set to make the NEXT `order.create` raise P2002 (order-number collision). */
  failNextOrderCreate: boolean;
  /** Set to make every `product.updateMany` guard fail (a "sold out mid-checkout" race). */
  forceUpdateManyMiss: boolean;
  /**
   * One-shot hook that runs the moment `$transaction` opens, BEFORE its
   * rollback snapshot is taken. Tests use it to simulate writes from a
   * concurrent transaction that committed in the window between the caller's
   * pre-transaction read and the transaction itself (e.g. a rival checkout
   * clearing the same cart). The hook's effects survive a rollback — the
   * rival's transaction was never ours to undo. Cleared after one fire.
   */
  beforeTransaction: (() => void) | null;
  /**
   * One-shot hook that runs the first time an `order` row is READ inside a
   * transaction, immediately after the read is handed back to the caller.
   *
   * This models the harder interleaving for `order-transition-service`: both
   * requests read `PENDING` and both pass the pure state-machine check, and
   * only then does a rival transaction commit. Because the mutation happens
   * after our snapshot, a naive fake would roll the rival's commit back along
   * with our own writes and the race could never be observed. Anything this
   * hook writes through `commitOrderStatus` is therefore replayed on rollback,
   * standing in for a transaction that had already committed.
   */
  afterOrderRead: (() => void) | null;
  /**
   * Applies a status change that is treated as ALREADY COMMITTED by a rival
   * transaction: it takes effect immediately and is preserved when the current
   * transaction rolls back.
   */
  commitOrderStatus(orderId: string, status: string): void;
  cartItem: {
    findMany(args?: Args): Promise<unknown[]>;
    findUnique(args: Args): Promise<unknown>;
    create(args: Args): Promise<unknown>;
    update(args: Args): Promise<unknown>;
    updateMany(args: Args): Promise<{ count: number }>;
    deleteMany(args: Args): Promise<{ count: number }>;
  };
  product: {
    findUnique(args: Args): Promise<unknown>;
    findUniqueOrThrow(args: Args): Promise<unknown>;
    findFirst(args?: Args): Promise<unknown>;
    findMany(args?: Args): Promise<unknown[]>;
    update(args: Args): Promise<unknown>;
    updateMany(args: Args): Promise<{ count: number }>;
    count(args?: Args): Promise<number>;
    create(args: Args): Promise<unknown>;
  };
  supplier: {
    findUnique(args: Args): Promise<unknown>;
    findFirst(args?: Args): Promise<unknown>;
    findMany(args?: Args): Promise<unknown[]>;
    create(args: Args): Promise<unknown>;
  };
  supplierProduct: {
    findUnique(args: Args): Promise<unknown>;
    findFirst(args?: Args): Promise<unknown>;
    findMany(args?: Args): Promise<unknown[]>;
    count(args?: Args): Promise<number>;
    create(args: Args): Promise<unknown>;
  };
  listingSupplierDetail: {
    findUnique(args: Args): Promise<unknown>;
    upsert(args: Args): Promise<unknown>;
    create(args: Args): Promise<unknown>;
    updateMany(args: Args): Promise<{ count: number }>;
    deleteMany(args: Args): Promise<{ count: number }>;
  };
  stockConfirmationRequest: {
    findMany(args?: Args): Promise<unknown[]>;
    findFirst(args?: Args): Promise<unknown>;
    create(args: Args): Promise<unknown>;
    updateMany(args: Args): Promise<{ count: number }>;
  };
  order: {
    create(args: Args): Promise<unknown>;
    findMany(args?: Args): Promise<unknown[]>;
    findFirst(args: Args): Promise<unknown>;
    findUnique(args: Args): Promise<unknown>;
    update(args: Args): Promise<unknown>;
    /**
     * Conditional multi-row update — the primitive `order-transition-service`
     * uses to CLAIM a transition. Returning `count: 0` when the `where` no
     * longer matches is what makes a lost race observable to the service, so
     * it must be a real filtered update and not a blanket write.
     */
    updateMany(args: Args): Promise<{ count: number }>;
    count(args?: Args): Promise<number>;
    aggregate(args?: Args): Promise<unknown>;
  };
  orderItem: {
    findMany(args?: Args): Promise<unknown[]>;
    aggregate(args?: Args): Promise<unknown>;
  };
  orderShipment: {
    findUnique(args: Args): Promise<unknown>;
    upsert(args: Args): Promise<unknown>;
    update(args: Args): Promise<unknown>;
  };
  payment: {
    create(args: Args): Promise<unknown>;
    findMany(args?: Args): Promise<unknown[]>;
    findFirst(args: Args): Promise<unknown>;
    findUnique(args: Args): Promise<unknown>;
    /**
     * The settlement claim primitive. As with `order.updateMany`, returning
     * `count: 0` when the guard (current status, missing provider id) no
     * longer matches is how a lost settlement race becomes observable — a
     * blanket write would hide exactly the duplicates these tests prove out.
     */
    updateMany(args: Args): Promise<{ count: number }>;
  };
  paymentEvent: {
    create(args: Args): Promise<unknown>;
    findUnique(args: Args): Promise<unknown>;
    updateMany(args: Args): Promise<{ count: number }>;
  };
  user: {
    findUnique(args: Args): Promise<unknown>;
  };
  auditLog: {
    create(args: Args): Promise<unknown>;
  };
  notification: {
    create(args: Args): Promise<unknown>;
  };
  seller: {
    findUnique(args: Args): Promise<unknown>;
  };
  profile: {
    findUnique(args: Args): Promise<unknown>;
  };
  category: {
    findUnique(args: Args): Promise<unknown>;
  };
  productImage: {
    deleteMany(args: Args): Promise<{ count: number }>;
  };
  productPriceTier: {
    deleteMany(args: Args): Promise<{ count: number }>;
    createMany(args: Args): Promise<{ count: number }>;
  };
  wishlist: {
    findUnique(args: Args): Promise<unknown>;
    create(args: Args): Promise<unknown>;
    delete(args: Args): Promise<unknown>;
    findMany(args?: Args): Promise<unknown[]>;
  };
  /**
   * Raw SQL — a recorded no-op. Its only production use in the covered
   * services is the initiation advisory lock (`pg_advisory_xact_lock`), which
   * has no observable effect on a single-threaded in-memory store.
   */
  $executeRaw(...args: unknown[]): Promise<number>;
  $transaction<T>(arg: ((tx: FakeMarketplaceStore) => Promise<T>) | Promise<unknown>[]): Promise<T>;
};

let seq = 0;
const nextId = (prefix: string) => `${prefix}-${(++seq).toString().padStart(4, "0")}`;

function matchesProductWhere(row: ProductRow, where: Args | undefined): boolean {
  if (!where) return true;
  if (typeof where.id === "string" && row.id !== where.id) return false;
  if (where.id && typeof where.id === "object") {
    const idWhere = where.id as { in?: string[]; not?: string };
    if (idWhere.in && !idWhere.in.includes(row.id)) return false;
    if (idWhere.not !== undefined && row.id !== idWhere.not) return false;
  }
  if (where.sellerId && row.sellerId !== where.sellerId) return false;
  if (typeof where.supplierProductId === "string" && row.supplierProductId !== where.supplierProductId) return false;
  if (where.supplierProductId && typeof where.supplierProductId === "object" && "in" in where.supplierProductId) {
    const list = (where.supplierProductId as { in: string[] }).in;
    if (!row.supplierProductId || !list.includes(row.supplierProductId)) return false;
  }
  if (typeof where.ownerId === "string" && row.ownerId !== where.ownerId) return false;
  if (typeof where.inventorySource === "string" && (row.inventorySource ?? "OWN_STOCK") !== where.inventorySource)
    return false;
  if (typeof where.stockAvailability === "string" && row.stockAvailability !== where.stockAvailability)
    return false;
  if (where.stockAvailability === null && row.stockAvailability !== null) return false;
  if (typeof where.status === "string" && row.status !== where.status) return false;
  if (where.status && typeof where.status === "object") {
    const statusWhere = where.status as { not?: string; in?: string[] };
    if (statusWhere.not !== undefined && row.status === statusWhere.not) return false;
    if (statusWhere.in && !statusWhere.in.includes(row.status)) return false;
  }
  if (where.quantity && typeof where.quantity === "object") {
    const q = where.quantity as { lte?: number; gte?: number };
    if (q.lte !== undefined && !(row.quantity <= q.lte)) return false;
    if (q.gte !== undefined && !(row.quantity >= q.gte)) return false;
  }
  return true;
}

function matchesOrderWhere(row: OrderRow, where: Args | undefined): boolean {
  if (!where) return true;
  if (typeof where.id === "string" && row.id !== where.id) return false;
  if (typeof where.buyerId === "string" && row.buyerId !== where.buyerId) return false;
  if (typeof where.sellerId === "string" && row.sellerId !== where.sellerId) return false;
  if (typeof where.status === "string" && row.status !== where.status) return false;
  if (where.status && typeof where.status === "object") {
    const s = where.status as { not?: string; in?: string[] };
    if (s.not !== undefined && row.status === s.not) return false;
    if (s.in && !s.in.includes(row.status)) return false;
  }
  return true;
}

function matchesPaymentWhere(row: PaymentRow, where: Args | undefined): boolean {
  if (!where) return true;
  if (typeof where.id === "string" && row.id !== where.id) return false;
  if (typeof where.orderId === "string" && row.orderId !== where.orderId) return false;
  if (typeof where.provider === "string" && row.provider !== where.provider) return false;
  if (typeof where.customerReference === "string" && row.customerReference !== where.customerReference)
    return false;
  if (typeof where.status === "string" && row.status !== where.status) return false;
  if (where.status && typeof where.status === "object") {
    const s = where.status as { in?: string[] };
    if (s.in && !s.in.includes(row.status)) return false;
  }
  // `providerTransactionId: null` is the "not yet claimed by the provider"
  // guard the initiation claim relies on.
  if (where.providerTransactionId === null && row.providerTransactionId !== null) return false;
  if (typeof where.providerTransactionId === "string" && row.providerTransactionId !== where.providerTransactionId)
    return false;
  // Prisma Json filter: `metadata: { path: ["paystack", "providerReference"], equals }`
  // — the webhook pipeline's fallback lookup for a provider-regenerated reference.
  if (where.metadata && typeof where.metadata === "object") {
    const m = where.metadata as { path?: unknown; equals?: unknown };
    if (Array.isArray(m.path)) {
      let value: unknown = row.metadata;
      for (const key of m.path) {
        value =
          value && typeof value === "object" && !Array.isArray(value)
            ? (value as Record<string, unknown>)[String(key)]
            : undefined;
      }
      if (m.equals !== undefined && value !== m.equals) return false;
    } else if (m.equals !== undefined && row.metadata !== m.equals) {
      return false;
    }
  }
  return true;
}

export function createFakeMarketplaceStore(): FakeMarketplaceStore {
  const tables: Tables = {
    products: new Map(),
    productImages: new Map(),
    productPriceTiers: new Map(),
    categories: new Map(),
    cartItems: new Map(),
    wishlists: new Map(),
    orders: new Map(),
    orderItems: new Map(),
    orderShipments: new Map(),
    payments: new Map(),
    paymentEvents: new Map(),
    sellers: new Map(),
    profiles: new Map(),
    users: new Map(),
    auditLogs: new Map(),
    notifications: new Map(),
    suppliers: new Map(),
    supplierProducts: new Map(),
    listingSupplierDetails: new Map(),
    stockConfirmationRequests: new Map(),
  };

  // Rows are mutated in place, so the snapshot must clone every ROW, not just
  // re-wrap the Map — otherwise a rollback would restore a live view of the
  // already-mutated objects (the exact bug this fake exists to prevent).
  const snapshot = (): Record<string, Map<string, unknown>> => {
    const out: Record<string, Map<string, unknown>> = {};
    for (const [name, map] of Object.entries(tables)) {
      const copy = new Map<string, unknown>();
      for (const [key, row] of map as Map<string, object>) {
        copy.set(key, { ...row });
      }
      out[name] = copy;
    }
    return out;
  };

  const restore = (snap: Record<string, Map<string, unknown>>, skip?: ReadonlySet<keyof Tables>) => {
    for (const [name, map] of Object.entries(tables)) {
      // Tables the failing transaction rolled back precisely via its undo log
      // (payments/paymentEvents) are skipped: restoring their snapshot here
      // would erase a CONCURRENT transaction's already-committed writes.
      if (skip?.has(name as keyof Tables)) continue;
      map.clear();
      for (const [key, row] of snap[name]!.entries()) {
        (map as Map<string, unknown>).set(key, row);
      }
    }
    // Re-apply writes that stand for a rival transaction which had already
    // committed by the time ours started rolling back. Without this, a
    // concurrent cancel could never be observed: our rollback would erase the
    // competitor's win and the test would pass for the wrong reason.
    for (const committed of committedWrites) {
      const table = tables[committed.table] as Map<string, unknown>;
      const row = table.get(committed.id);
      if (row) Object.assign(row, committed.row);
    }
  };

  const sellerByUserId = (userId: string): SellerRow | undefined =>
    [...tables.sellers.values()].find((s) => s.userId === userId);

  // Writes that model an already-committed rival transaction. Replayed after a
  // rollback so a lost race is visible to the test.
  const committedWrites: Array<{ table: keyof Tables; id: string; row: Record<string, unknown> }> = [];

  function withSupplierProduct(product: ProductRow): Record<string, unknown> {
    const supplierProduct = product.supplierProductId
      ? tables.supplierProducts.get(product.supplierProductId)
      : undefined;
    return {
      ...product,
      supplierProduct: supplierProduct
        ? { ...supplierProduct, supplier: tables.suppliers.get(supplierProduct.supplierId) ?? null }
        : null,
    };
  }

  function attachProduct(product: ProductRow, takeImages?: number, includeSupplierDetail?: boolean) {
    const images = [...tables.productImages.values()]
      .filter((img) => img.productId === product.id)
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .slice(0, takeImages ?? Number.POSITIVE_INFINITY);
    const seller = tables.sellers.get(product.sellerId);
    const category = tables.categories.get(product.categoryId);
    return {
      ...withSupplierProduct(product),
      ...(includeSupplierDetail
        ? {
            supplierDetail:
              [...tables.listingSupplierDetails.values()].find(
                (detail) => detail.productId === product.id
              ) ?? null,
          }
        : {}),
      priceTiers: [...tables.productPriceTiers.values()]
        .filter((tier) => tier.productId === product.id)
        .sort((a, b) => a.minQuantity - b.minQuantity)
        .map(({ minQuantity, unitPriceCents }) => ({ minQuantity, unitPriceCents })),
      // Product-detail GET now selects the owning user's role for the
      // server-side public-catalogue visibility rule. Keep that relation
      // available in the fake Prisma store just as the real relation is.
      owner: tables.users.get(product.ownerId) ?? {
        id: product.ownerId,
        email: `${product.ownerId}@example.com`,
        role: "BUYER",
      },
      images,
      seller: seller
        ? {
            id: seller.id,
            businessName: seller.businessName,
            verificationStatus: seller.verificationStatus,
            slug: seller.slug,
            county: seller.county,
            logoUrl: null,
            ratingAverage: 0,
            ratingCount: 0,
          }
        : null,
      category: category ?? null,
    };
  }

  function assertCartUnique(userId: string, productId: string, ignoreId?: string) {
    for (const row of tables.cartItems.values()) {
      if (row.id === ignoreId) continue;
      if (row.userId === userId && row.productId === productId) {
        throw new PrismaKnownError(
          "P2002",
          "Unique constraint failed on cart_items.user_id, cart_items.product_id"
        );
      }
    }
  }

  function assertWishlistUnique(userId: string, productId: string) {
    for (const row of tables.wishlists.values()) {
      if (row.userId === userId && row.productId === productId) {
        throw new PrismaKnownError(
          "P2002",
          "Unique constraint failed on wishlists.user_id, wishlists.product_id"
        );
      }
    }
  }

  /**
   * `payments.provider_transaction_id` and `payments.provider_reference` are
   * `@unique` in the schema. Enforcing them here is what lets tests prove the
   * idempotency story: a second insert/claim carrying the same provider
   * identifier must blow up with P2002 exactly as Postgres would make it.
   */
  function assertPaymentUniques(
    data: { providerTransactionId: string | null; providerReference: string | null },
    ignoreId: string | undefined
  ) {
    for (const row of tables.payments.values()) {
      if (ignoreId !== undefined && row.id === ignoreId) continue;
      if (data.providerTransactionId && row.providerTransactionId === data.providerTransactionId) {
        throw new PrismaKnownError(
          "P2002",
          "Unique constraint failed on payments.provider_transaction_id"
        );
      }
      if (data.providerReference && row.providerReference === data.providerReference) {
        throw new PrismaKnownError(
          "P2002",
          "Unique constraint failed on payments.provider_reference"
        );
      }
    }
  }

  function merge(row: Record<string, unknown>, data: Args) {
    for (const [key, value] of Object.entries(data)) {
      if (value === undefined) continue;
      if (key === "images" || key === "items") continue; // nested writes handled by callers
      if (value && typeof value === "object" && !(value instanceof Date)) {
        const v = value as { increment?: number; decrement?: number };
        if (v.increment !== undefined) {
          row[key] = (row[key] as number) + v.increment;
          continue;
        }
        if (v.decrement !== undefined) {
          row[key] = (row[key] as number) - v.decrement;
          continue;
        }
      }
      row[key] = value;
    }
  }

  /**
   * Applies a Prisma `select` to a row. Fields the caller did not ask for are
   * dropped, so a service that accidentally reads a field it did not select
   * sees `undefined` here exactly as it would against a real client.
   */
  function project(row: object, select?: Args): Record<string, unknown> {
    if (!select) return { ...row };
    const out: Record<string, unknown> = {};
    for (const [key, wanted] of Object.entries(select)) {
      if (!wanted) continue;
      const val = (row as Record<string, unknown>)[key];
      if (
        typeof wanted === "object" &&
        wanted !== null &&
        "select" in wanted &&
        typeof val === "object" &&
        val !== null
      ) {
        if (Array.isArray(val)) {
          const take = "take" in wanted && typeof wanted.take === "number" ? wanted.take : val.length;
          out[key] = val.slice(0, take).map((entry) => project(entry, wanted.select as Args));
        } else {
          out[key] = project(val, wanted.select as Args);
        }
      } else {
        out[key] = val;
      }
    }
    return out;
  }

  function attachOrder(row: OrderRow, include: Args) {
    const out: Record<string, unknown> = { ...row };

    if (include.items) {
      const spec = include.items as { include?: { product?: unknown }; select?: { product?: unknown } };
      const itemsInclude = spec.include ?? spec.select;
      out.items = [...tables.orderItems.values()]
        .filter((item) => item.orderId === row.id)
        .map((item) => {
          const itemOut: Record<string, unknown> = { ...item };
          if (itemsInclude?.product) {
            const product = tables.products.get(item.productId);
            if (product) {
              itemOut.product = {
                ...product,
                images: [...tables.productImages.values()]
                  .filter((img) => img.productId === product.id)
                  .sort((a, b) => a.sortOrder - b.sortOrder)
                  .slice(0, 1),
              };
            }
          }
          return itemOut;
        });
    }

    if (include.seller) {
      const seller = tables.sellers.get(row.sellerId);
      out.seller = seller
        ? {
            id: seller.id,
            businessName: seller.businessName,
            slug: seller.slug,
            verificationStatus: seller.verificationStatus,
          }
        : null;
    }

    if (include.buyer) {
      const profile = tables.profiles.get(row.buyerId);
      out.buyer = { profile: profile ? { fullName: profile.fullName } : null };
    }

    if (include.shipment) {
      out.shipment = [...tables.orderShipments.values()].find((shipment) => shipment.orderId === row.id) ?? null;
    }

    return out;
  }

  const store: FakeMarketplaceStore = {
    tables,
    operations: [],
    failNextOrderCreate: false,
    forceUpdateManyMiss: false,
    beforeTransaction: null,
    afterOrderRead: null,

    commitOrderStatus(orderId, status) {
      const row = tables.orders.get(orderId);
      if (!row) return;
      row.status = status;
      row.updatedAt = new Date();
      committedWrites.push({ table: "orders", id: orderId, row: { status, updatedAt: row.updatedAt } });
    },

    cartItem: {
      async findMany(args = {}) {
        store.operations.push("cartItem.findMany");
        const where = (args.where ?? {}) as Args;
        const rows = [...tables.cartItems.values()].filter((row) => {
          if (typeof where.userId === "string" && row.userId !== where.userId) return false;
          if (where.product && typeof where.product === "object") {
            const product = tables.products.get(row.productId);
            const productWhere = where.product as { status?: string };
            if (productWhere.status && product?.status !== productWhere.status) return false;
          }
          return true;
        });

        if (args.include || args.select) {
          return rows.map((row) => {
            const product = tables.products.get(row.productId)!;
            const enriched = { ...row, product: attachProduct(product, 1) };
            return args.select ? project(enriched, args.select as Args) : enriched;
          });
        }
        return rows.map((row) => ({ ...row }));
      },
      async findUnique(args) {
        store.operations.push("cartItem.findUnique");
        const where = args.where as
          | { id?: string; userId_productId?: { userId: string; productId: string } }
          | undefined;
        for (const row of tables.cartItems.values()) {
          if (where?.id !== undefined && row.id !== where.id) continue;
          if (where?.userId_productId) {
            const key = where.userId_productId;
            if (row.userId !== key.userId || row.productId !== key.productId) continue;
          }
          return { ...row };
        }
        return null;
      },
      async create(args) {
        store.operations.push("cartItem.create");
        const data = args.data as { userId: string; productId: string; quantity?: number };
        assertCartUnique(data.userId, data.productId);
        const row: CartItemRow = {
          id: nextId("cart"),
          userId: data.userId,
          productId: data.productId,
          quantity: data.quantity ?? 1,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        tables.cartItems.set(row.id, row);
        return { ...row };
      },
      async update(args) {
        store.operations.push("cartItem.update");
        const where = args.where as { id?: string; userId_productId?: { userId: string; productId: string } };
        let target: CartItemRow | undefined;
        if (where.id !== undefined) {
          target = tables.cartItems.get(where.id);
        } else if (where.userId_productId) {
          const key = where.userId_productId;
          target = [...tables.cartItems.values()].find(
            (row) => row.userId === key.userId && row.productId === key.productId
          );
        }
        if (!target) throw new PrismaKnownError("P2025", "cart item to update not found");
        merge(target as unknown as Record<string, unknown>, args.data as Args);
        target.updatedAt = new Date();
        return { ...target };
      },
      async updateMany(args) {
        store.operations.push("cartItem.updateMany");
        const where = args.where as {
          userId?: string;
          productId?: string | { in: string[] };
        };
        let count = 0;
        for (const row of tables.cartItems.values()) {
          if (where.userId !== undefined && row.userId !== where.userId) continue;
          if (typeof where.productId === "string" && row.productId !== where.productId) continue;
          if (
            where.productId &&
            typeof where.productId === "object" &&
            !where.productId.in.includes(row.productId)
          )
            continue;
          merge(row as unknown as Record<string, unknown>, args.data as Args);
          row.updatedAt = new Date();
          count++;
        }
        return { count };
      },
      async deleteMany(args) {
        store.operations.push("cartItem.deleteMany");
        const where = args.where as {
          userId?: string;
          productId?: string | { in: string[] };
        };
        let count = 0;
        for (const [id, row] of [...tables.cartItems.entries()]) {
          if (where.userId !== undefined && row.userId !== where.userId) continue;
          if (typeof where.productId === "string" && row.productId !== where.productId) continue;
          if (
            where.productId &&
            typeof where.productId === "object" &&
            !where.productId.in.includes(row.productId)
          )
            continue;
          tables.cartItems.delete(id);
          count++;
        }
        return { count };
      },
    },

    product: {
      async findUnique(args) {
        store.operations.push("product.findUnique");
        const row = tables.products.get((args.where as { id: string }).id);
        if (!row) return null;
        const include = args.include as Args | undefined;
        if (include && (include.images || include.category || include.seller || include.supplierDetail)) {
          return attachProduct(row, undefined, Boolean(include.supplierDetail));
        }
        const select = args.select as Args | undefined;
        return select ? project(attachProduct(row), select) : { ...row };
      },
      async findUniqueOrThrow(args) {
        store.operations.push("product.findUniqueOrThrow");
        const row = tables.products.get((args.where as { id: string }).id);
        if (!row) throw new PrismaKnownError("P2025", "product to update not found");
        return { ...row };
      },
      async findFirst(args = {}) {
        store.operations.push("product.findFirst");
        const where = args.where as Args | undefined;
        const row = [...tables.products.values()].find((r) =>
          matchesProductWhere(r, where)
        );
        if (!row) return null;
        const select = args.select as Args | undefined;
        if (select) {
          return project(attachProduct(row), select);
        }
        const include = args.include as Args | undefined;
        if (include && (include.images || include.category || include.seller)) {
          return attachProduct(row);
        }
        return { ...row };
      },
      async findMany(args = {}) {
        store.operations.push("product.findMany");
        const where = args.where as Args | undefined;
        const rows = [...tables.products.values()].filter((row) =>
          matchesProductWhere(row, where)
        );
        const select = args.select as Args | undefined;
        if (select) {
          const projected = rows.map((row) => project(attachProduct(row), select));
          const take = args.take as number | undefined;
          return take !== undefined ? projected.slice(0, take) : projected;
        }
        const include = args.include as Args | undefined;
        const mapped = include
          ? rows.map((r) => attachProduct(r))
          : rows.map((r) => ({ ...r }));
        const take = args.take as number | undefined;
        return take !== undefined ? mapped.slice(0, take) : mapped;
      },
      async update(args) {
        store.operations.push("product.update");
        const row = tables.products.get((args.where as { id: string }).id);
        if (!row) throw new PrismaKnownError("P2025", "product to update not found");
        const data = args.data as Args;
        merge(row as unknown as Record<string, unknown>, data);

        const nestedImages = data.images as
          | { create?: Array<Record<string, unknown>> }
          | undefined;
        if (nestedImages?.create) {
          for (const [index, img] of nestedImages.create.entries()) {
            const imageRow: ProductImageRow = {
              id: nextId("img"),
              productId: row.id,
              url: String(img.url),
              cloudinaryId: String(img.cloudinaryId),
              sortOrder: typeof img.sortOrder === "number" ? img.sortOrder : index,
              isPrimary: Boolean(img.isPrimary),
            };
            tables.productImages.set(imageRow.id, imageRow);
          }
        }
        row.updatedAt = new Date();

        const include = args.include as Args | undefined;
        if (include && (include.images || include.category)) {
          return attachProduct(row);
        }
        return { ...row };
      },
      async updateMany(args) {
        store.operations.push("product.updateMany");
        if (store.forceUpdateManyMiss) return { count: 0 };
        const where = args.where as Args;
        const data = args.data as Args;
        let count = 0;
        for (const row of tables.products.values()) {
          if (!matchesProductWhere(row, where)) continue;
          merge(row as unknown as Record<string, unknown>, data);
          row.updatedAt = new Date();
          count++;
        }
        return { count };
      },
      async count(args = {}) {
        store.operations.push("product.count");
        const where = args.where as Args | undefined;
        return [...tables.products.values()].filter((row) =>
          matchesProductWhere(row, where)
        ).length;
      },
      async create(args) {
        store.operations.push("product.create");
        const data = args.data as Args & {
          images?: { create?: Array<Record<string, unknown>> };
        };
        const supplierProductId = data.supplierProductId ? String(data.supplierProductId) : null;
        if (supplierProductId) {
          for (const other of tables.products.values()) {
            if (
              other.sellerId === String(data.sellerId) &&
              other.supplierProductId === supplierProductId &&
              other.status !== "REMOVED"
            ) {
              throw new PrismaKnownError(
                "P2002",
                "Unique constraint failed on products.products_seller_supplier_product_unique"
              );
            }
          }
        }
        const row: ProductRow = {
          // UUID on purpose: the API routes validate product ids with zod's
          // `.uuid()`, and this fake must clear the same gate a real row would.
          id: randomUUID(),
          sellerId: String(data.sellerId),
          ownerId: String(data.ownerId),
          categoryId: String(data.categoryId),
          supplierProductId,
          inventorySource: String(data.inventorySource ?? "OWN_STOCK"),
          stockAvailability:
            data.stockAvailability === undefined ? null : (data.stockAvailability as string | null),
          stockConfirmedAt:
            data.stockConfirmedAt instanceof Date ? data.stockConfirmedAt : null,
          title: String(data.title),
          slug: String(data.slug),
          description: String(data.description ?? ""),
          priceCents: Number(data.priceCents ?? 0),
          isNegotiable: Boolean(data.isNegotiable),
          condition: String(data.condition ?? "GOOD"),
          brand: (data.brand as string | null) ?? null,
          quantity: Number(data.quantity ?? 1),
          contactPreference: String(data.contactPreference ?? "ANY"),
          county: String(data.county ?? ""),
          subCounty: (data.subCounty as string | null) ?? null,
          status: String(data.status ?? "PENDING_REVIEW"),
          viewCount: 0,
          favoriteCount: 0,
          isFeatured: false,
          publishedAt: (data.publishedAt as Date | null) ?? null,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        for (const other of tables.products.values()) {
          if (other.slug === row.slug) {
            throw new PrismaKnownError("P2002", "Unique constraint failed on products.slug");
          }
        }
        tables.products.set(row.id, row);
        for (const [index, img] of (data.images?.create ?? []).entries()) {
          const imageRow: ProductImageRow = {
            id: nextId("img"),
            productId: row.id,
            url: String(img.url),
            cloudinaryId: String(img.cloudinaryId),
            sortOrder: typeof img.sortOrder === "number" ? img.sortOrder : index,
            isPrimary: Boolean(img.isPrimary),
          };
          tables.productImages.set(imageRow.id, imageRow);
        }
        const select = args.select as Args | undefined;
        if (select) {
          return project(row, select);
        }
        return { ...row };
      },
    },

    supplier: {
      async findUnique(args) {
        store.operations.push("supplier.findUnique");
        const id = (args.where as { id: string }).id;
        const row = tables.suppliers.get(id);
        if (!row) return null;
        const select = args.select as Args | undefined;
        return select ? project(row, select) : { ...row };
      },
      async findFirst(args = {}) {
        store.operations.push("supplier.findFirst");
        const where = args.where as Args | undefined;
        for (const row of tables.suppliers.values()) {
          if (where?.id && row.id !== where.id) continue;
          if (where?.status && row.status !== where.status) continue;
          const select = args.select as Args | undefined;
          return select ? project(row, select) : { ...row };
        }
        return null;
      },
      async findMany(_args = {}) {
        store.operations.push("supplier.findMany");
        return [...tables.suppliers.values()].map((r) => ({ ...r }));
      },
      async create(args) {
        store.operations.push("supplier.create");
        const data = args.data as Args;
        const row: SupplierRow = {
          id: String(data.id ?? randomUUID()),
          name: String(data.name),
          slug: String(data.slug),
          region: (data.region as "KENYA" | "INTERNATIONAL") ?? "KENYA",
          countryCode: String(data.countryCode ?? "KE"),
          status: (data.status as "PENDING" | "APPROVED" | "REJECTED" | "SUSPENDED") ?? "PENDING",
          contactEmail: (data.contactEmail as string | null) ?? null,
          contactPhone: (data.contactPhone as string | null) ?? null,
          websiteUrl: (data.websiteUrl as string | null) ?? null,
          notes: (data.notes as string | null) ?? null,
          approvedAt: (data.approvedAt as Date | null) ?? null,
          legalName: (data.legalName as string | null) ?? null,
          registrationNumber: (data.registrationNumber as string | null) ?? null,
          contactName: (data.contactName as string | null) ?? null,
          physicalAddress: (data.physicalAddress as string | null) ?? null,
          verificationNotes: (data.verificationNotes as string | null) ?? null,
          statusChangedAt: (data.statusChangedAt as Date | null) ?? null,
          statusReason: (data.statusReason as string | null) ?? null,
          deliveryCounties: (data.deliveryCounties as string[]) ?? [],
          returnTerms: (data.returnTerms as string | null) ?? null,
          paymentTerms: (data.paymentTerms as string | null) ?? null,
          paymentResponsibility: (data.paymentResponsibility as string) ?? "UNDEFINED",
          commercialTermsVerifiedAt: (data.commercialTermsVerifiedAt as Date | null) ?? null,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        tables.suppliers.set(row.id, row);
        return { ...row };
      },
    },

    supplierProduct: {
      async findUnique(args) {
        store.operations.push("supplierProduct.findUnique");
        const id = (args.where as { id: string }).id;
        const row = tables.supplierProducts.get(id);
        if (!row) return null;
        const supplier = tables.suppliers.get(row.supplierId);
        const enriched = { ...row, supplier: supplier ? { ...supplier } : null };
        const select = args.select as Args | undefined;
        return select ? project(enriched, select) : enriched;
      },
      async findFirst(args = {}) {
        store.operations.push("supplierProduct.findFirst");
        const where = args.where as Args | undefined;
        for (const row of tables.supplierProducts.values()) {
          if (where?.id && row.id !== where.id) continue;
          if (where?.isActive !== undefined && row.isActive !== where.isActive) continue;
          if (where?.approvalStatus && row.approvalStatus !== where.approvalStatus) continue;
          if (where?.stockStatus && row.stockStatus !== where.stockStatus) continue;
          if (where?.manualRefreshRequired !== undefined && row.manualRefreshRequired !== where.manualRefreshRequired) continue;
          const supplier = tables.suppliers.get(row.supplierId);
          if (where?.supplier && typeof where.supplier === "object") {
            const sw = where.supplier as { status?: string; region?: string };
            if (sw.status && (!supplier || supplier.status !== sw.status)) continue;
            if (sw.region && (!supplier || supplier.region !== sw.region)) continue;
          }
          const enriched = { ...row, supplier: supplier ? { ...supplier } : null };
          const select = args.select as Args | undefined;
          return select ? project(enriched, select) : enriched;
        }
        return null;
      },
      async findMany(args = {}) {
        store.operations.push("supplierProduct.findMany");
        const where = args.where as Args | undefined;
        let rows = [...tables.supplierProducts.values()].filter((row) => {
          if (where?.id && row.id !== where.id) return false;
          if (where?.isActive !== undefined && row.isActive !== where.isActive) return false;
          if (where?.approvalStatus && row.approvalStatus !== where.approvalStatus) return false;
          if (where?.stockStatus && row.stockStatus !== where.stockStatus) return false;
          if (where?.manualRefreshRequired !== undefined && row.manualRefreshRequired !== where.manualRefreshRequired) return false;
          const supplier = tables.suppliers.get(row.supplierId);
          if (where?.supplier && typeof where.supplier === "object") {
            const sw = where.supplier as { status?: string; region?: string };
            if (sw.status && (!supplier || supplier.status !== sw.status)) return false;
            if (sw.region && (!supplier || supplier.region !== sw.region)) return false;
          }
          if (where?.OR && Array.isArray(where.OR)) {
            const matchesOr = where.OR.some((clause: Args) => {
              if (clause.title && typeof clause.title === "object") {
                const contains = String((clause.title as { contains: string }).contains).toLowerCase();
                if (row.title.toLowerCase().includes(contains)) return true;
              }
              if (clause.description && typeof clause.description === "object") {
                const contains = String((clause.description as { contains: string }).contains).toLowerCase();
                if (row.description?.toLowerCase().includes(contains)) return true;
              }
              if (clause.sku && typeof clause.sku === "object") {
                const contains = String((clause.sku as { contains: string }).contains).toLowerCase();
                if (row.sku?.toLowerCase().includes(contains)) return true;
              }
              return false;
            });
            if (!matchesOr) return false;
          }
          return true;
        });
        const skip = (args.skip as number | undefined) ?? 0;
        const take = args.take as number | undefined;
        rows = rows.slice(skip, take !== undefined ? skip + take : undefined);
        const select = args.select as Args | undefined;
        return rows.map((row) => {
          const supplier = tables.suppliers.get(row.supplierId);
          const enriched = { ...row, supplier: supplier ? { ...supplier } : null };
          return select ? project(enriched, select) : enriched;
        });
      },
      async count(args = {}) {
        store.operations.push("supplierProduct.count");
        const where = args.where as Args | undefined;
        return [...tables.supplierProducts.values()].filter((row) => {
          if (where?.id && row.id !== where.id) return false;
          if (where?.isActive !== undefined && row.isActive !== where.isActive) return false;
          if (where?.approvalStatus && row.approvalStatus !== where.approvalStatus) return false;
          if (where?.stockStatus && row.stockStatus !== where.stockStatus) return false;
          if (where?.manualRefreshRequired !== undefined && row.manualRefreshRequired !== where.manualRefreshRequired) return false;
          const supplier = tables.suppliers.get(row.supplierId);
          if (where?.supplier && typeof where.supplier === "object") {
            const sw = where.supplier as { status?: string; region?: string };
            if (sw.status && (!supplier || supplier.status !== sw.status)) return false;
            if (sw.region && (!supplier || supplier.region !== sw.region)) return false;
          }
          if (where?.OR && Array.isArray(where.OR)) {
            const matchesOr = where.OR.some((clause: Args) => {
              if (clause.title && typeof clause.title === "object") {
                const contains = String((clause.title as { contains: string }).contains).toLowerCase();
                if (row.title.toLowerCase().includes(contains)) return true;
              }
              if (clause.description && typeof clause.description === "object") {
                const contains = String((clause.description as { contains: string }).contains).toLowerCase();
                if (row.description?.toLowerCase().includes(contains)) return true;
              }
              if (clause.sku && typeof clause.sku === "object") {
                const contains = String((clause.sku as { contains: string }).contains).toLowerCase();
                if (row.sku?.toLowerCase().includes(contains)) return true;
              }
              return false;
            });
            if (!matchesOr) return false;
          }
          return true;
        }).length;
      },
      async create(args) {
        store.operations.push("supplierProduct.create");
        const data = args.data as Args;
        const row: SupplierProductRow = {
          id: String(data.id ?? randomUUID()),
          supplierId: String(data.supplierId),
          externalProductId: (data.externalProductId as string | null) ?? null,
          title: String(data.title),
          description: (data.description as string | null) ?? null,
          sku: (data.sku as string | null) ?? null,
          sourceUrl: (data.sourceUrl as string | null) ?? null,
          imageUrl: (data.imageUrl as string | null) ?? null,
          costMinor: Number(data.costMinor ?? 0),
          currency: String(data.currency ?? "KES"),
          availableQuantity: (data.availableQuantity as number | null) ?? null,
          isActive: data.isActive !== undefined ? Boolean(data.isActive) : true,
          lastSyncedAt: (data.lastSyncedAt as Date | null) ?? null,
          deliveryChargeMinor: (data.deliveryChargeMinor as number | null) ?? null,
          approvalStatus: String(data.approvalStatus ?? "DRAFT"),
          submittedAt: (data.submittedAt as Date | null) ?? null,
          stockStatus: String(data.stockStatus ?? "UNKNOWN"),
          costStatus: String(data.costStatus ?? "ESTIMATED"),
          manualRefreshRequired: data.manualRefreshRequired !== undefined ? Boolean(data.manualRefreshRequired) : true,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        tables.supplierProducts.set(row.id, row);
        return { ...row };
      },
    },

    listingSupplierDetail: {
      async findUnique(args) {
        store.operations.push("listingSupplierDetail.findUnique");
        const productId = (args.where as { productId: string }).productId;
        const row = [...tables.listingSupplierDetails.values()].find(
          (detail) => detail.productId === productId
        );
        return row ? { ...row } : null;
      },
      async upsert(args) {
        store.operations.push("listingSupplierDetail.upsert");
        const where = args.where as { productId: string };
        const existing = [...tables.listingSupplierDetails.values()].find(
          (detail) => detail.productId === where.productId
        );
        if (existing) {
          merge(existing as unknown as Record<string, unknown>, args.update as Args);
          existing.updatedAt = new Date();
          return { ...existing };
        }
        const data = args.create as Args;
        const row: ListingSupplierDetailRow = {
          id: randomUUID(),
          productId: String(data.productId),
          supplierName: (data.supplierName as string | null) ?? null,
          supplierContact: (data.supplierContact as string | null) ?? null,
          supplierReferenceCode: (data.supplierReferenceCode as string | null) ?? null,
          purchasePriceCents: (data.purchasePriceCents as number | null) ?? null,
          currency: String(data.currency ?? "KES"),
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        tables.listingSupplierDetails.set(row.id, row);
        return { ...row };
      },
      async create(args) {
        store.operations.push("listingSupplierDetail.create");
        const data = args.data as Args;
        for (const other of tables.listingSupplierDetails.values()) {
          if (other.productId === String(data.productId)) {
            throw new PrismaKnownError(
              "P2002",
              "Unique constraint failed on listing_supplier_details.product_id"
            );
          }
        }
        const row: ListingSupplierDetailRow = {
          id: randomUUID(),
          productId: String(data.productId),
          supplierName: (data.supplierName as string | null) ?? null,
          supplierContact: (data.supplierContact as string | null) ?? null,
          supplierReferenceCode: (data.supplierReferenceCode as string | null) ?? null,
          purchasePriceCents: (data.purchasePriceCents as number | null) ?? null,
          currency: String(data.currency ?? "KES"),
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        tables.listingSupplierDetails.set(row.id, row);
        return { ...row };
      },
      async updateMany(args) {
        store.operations.push("listingSupplierDetail.updateMany");
        const where = args.where as { productId?: string };
        let count = 0;
        for (const row of tables.listingSupplierDetails.values()) {
          if (where.productId && row.productId !== where.productId) continue;
          merge(row as unknown as Record<string, unknown>, args.data as Args);
          row.updatedAt = new Date();
          count++;
        }
        return { count };
      },
      async deleteMany(args) {
        store.operations.push("listingSupplierDetail.deleteMany");
        const where = args.where as { productId?: string };
        let count = 0;
        for (const [id, row] of [...tables.listingSupplierDetails.entries()]) {
          if (where.productId && row.productId !== where.productId) continue;
          tables.listingSupplierDetails.delete(id);
          count++;
        }
        return { count };
      },
    },

    stockConfirmationRequest: {
      async findMany(args = {}) {
        store.operations.push("stockConfirmationRequest.findMany");
        const where = (args.where ?? {}) as Args;
        const rows = [...tables.stockConfirmationRequests.values()].filter((row) => {
          if (typeof where.productId === "string" && row.productId !== where.productId) return false;
          if (where.productId && typeof where.productId === "object" && "in" in where.productId) {
            if (!(where.productId as { in: string[] }).in.includes(row.productId)) return false;
          }
          if (typeof where.buyerId === "string" && row.buyerId !== where.buyerId) return false;
          if (typeof where.status === "string" && row.status !== where.status) return false;
          return true;
        });
        return rows.map((row) => project(row, args.select as Args | undefined));
      },
      async findFirst(args = {}) {
        store.operations.push("stockConfirmationRequest.findFirst");
        const where = (args.where ?? {}) as Args;
        const row = [...tables.stockConfirmationRequests.values()].find((candidate) => {
          if (typeof where.productId === "string" && candidate.productId !== where.productId)
            return false;
          if (typeof where.buyerId === "string" && candidate.buyerId !== where.buyerId)
            return false;
          if (typeof where.status === "string" && candidate.status !== where.status) return false;
          return true;
        });
        return row ? project(row, args.select as Args | undefined) : null;
      },
      async create(args) {
        store.operations.push("stockConfirmationRequest.create");
        const data = args.data as Args;
        const row: StockConfirmationRequestRow = {
          id: randomUUID(),
          productId: String(data.productId),
          buyerId: String(data.buyerId),
          status: String(data.status ?? "PENDING"),
          requestedAt: new Date(),
          resolvedAt: null,
        };
        tables.stockConfirmationRequests.set(row.id, row);
        return project(row, args.select as Args | undefined);
      },
      async updateMany(args) {
        store.operations.push("stockConfirmationRequest.updateMany");
        const where = args.where as Args;
        let count = 0;
        for (const row of tables.stockConfirmationRequests.values()) {
          if (typeof where.productId === "string" && row.productId !== where.productId) continue;
          if (typeof where.buyerId === "string" && row.buyerId !== where.buyerId) continue;
          if (typeof where.status === "string" && row.status !== where.status) continue;
          if (where.id && typeof where.id === "object" && "in" in where.id) {
            if (!(where.id as { in: string[] }).in.includes(row.id)) continue;
          }
          merge(row as unknown as Record<string, unknown>, args.data as Args);
          count++;
        }
        return { count };
      },
    },

    order: {
      async create(args) {
        store.operations.push("order.create");
        if (store.failNextOrderCreate) {
          store.failNextOrderCreate = false;
          throw new PrismaKnownError("P2002", "Unique constraint failed on orders.order_number");
        }
        const data = args.data as Args & {
          orderNumber: string;
          items?: { create?: Array<Record<string, unknown>> };
        };
        for (const other of tables.orders.values()) {
          if (other.orderNumber === data.orderNumber) {
            throw new PrismaKnownError("P2002", "Unique constraint failed on orders.order_number");
          }
        }
        const row: OrderRow = {
          // A real UUID, because `orders.id` is `@db.Uuid` in the schema and
          // route-level validation checks the path segment for UUID shape. A
          // synthetic `ord-0001` would fail that check for the wrong reason.
          id: randomUUID(),
          orderNumber: data.orderNumber,
          buyerId: String(data.buyerId),
          sellerId: String(data.sellerId),
          status: String(data.status ?? "PENDING"),
          subtotalCents: Number(data.subtotalCents ?? 0),
          deliveryFeeCents: Number(data.deliveryFeeCents ?? 0),
          deliveryFeeStatus: String(data.deliveryFeeStatus ?? "ESTIMATED"),
          totalCents: Number(data.totalCents ?? 0),
          deliveredAt: data.deliveredAt instanceof Date ? data.deliveredAt : null,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        tables.orders.set(row.id, row);

        for (const item of data.items?.create ?? []) {
          const itemRow: OrderItemRow = {
            id: nextId("oi"),
            orderId: row.id,
            productId: String(item.productId),
            quantity: Number(item.quantity ?? 1),
            unitPriceCents: Number(item.unitPriceCents ?? 0),
            totalCents: Number(item.totalCents ?? 0),
            supplierProductId: (item.supplierProductId as string | null) ?? null,
            supplierProductTitle: (item.supplierProductTitle as string | null) ?? null,
            supplierSku: (item.supplierSku as string | null) ?? null,
            createdAt: new Date(),
          };
          tables.orderItems.set(itemRow.id, itemRow);
        }
        return { ...row };
      },
      async findMany(args = {}) {
        store.operations.push("order.findMany");
        const where = args.where as Args | undefined;
        const include = args.include as Args | undefined;
        const rows = [...tables.orders.values()]
          .filter((row) => matchesOrderWhere(row, where))
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
        const select = args.select as Args | undefined;
        if (select) return rows.map((row) => project(attachOrder(row, select), select));
        if (!include) return rows.map((r) => ({ ...r }));
        return rows.map((row) => attachOrder(row, include));
      },
      async findFirst(args) {
        store.operations.push("order.findFirst");
        const where = args.where as Args | undefined;
        const include = args.include as Args | undefined;
        const row = [...tables.orders.values()].find((r) => matchesOrderWhere(r, where));
        if (!row) return null;
        const select = args.select as Args | undefined;
        const result = select ? project(attachOrder(row, select), select) : include ? attachOrder(row, include) : { ...row };
        // Give a test the chance to model a rival transaction committing in the
        // window between this read and the caller's next write.
        if (store.afterOrderRead) {
          const hook = store.afterOrderRead;
          store.afterOrderRead = null;
          hook();
        }
        return result;
      },
      async count(args = {}) {
        store.operations.push("order.count");
        const where = args.where as Args | undefined;
        return [...tables.orders.values()].filter((row) => matchesOrderWhere(row, where)).length;
      },
      async findUnique(args) {
        store.operations.push("order.findUnique");
        const where = (args.where ?? {}) as Args;
        const row = [...tables.orders.values()].find((r) => matchesOrderWhere(r, where));
        if (!row) return null;
        return project(row, args.select as Args | undefined);
      },
      async update(args) {
        store.operations.push("order.update");
        const id = (args.where as { id: string }).id;
        const row = tables.orders.get(id);
        if (!row) throw new PrismaKnownError("P2025", "order row to update not found");
        merge(row as unknown as Record<string, unknown>, args.data as Args);
        row.updatedAt = new Date();
        return { ...row };
      },
      /**
       * The claim primitive. Applies `data` ONLY to rows matching `where` and
       * reports how many were touched — so a transition whose `where` no longer
       * matches (because a competing transaction already moved the row) gets
       * `count: 0` and the service can abort before it does anything else.
       */
      async updateMany(args) {
        store.operations.push("order.updateMany");
        const where = args.where as Args | undefined;
        const rows = [...tables.orders.values()].filter((row) => matchesOrderWhere(row, where));
        for (const row of rows) {
          merge(row as unknown as Record<string, unknown>, args.data as Args);
          row.updatedAt = new Date();
        }
        return { count: rows.length };
      },
      async aggregate(args = {}) {
        store.operations.push("order.aggregate");
        const where = args.where as Args | undefined;
        const sum = (args._sum ?? {}) as Record<string, boolean>;
        const rows = [...tables.orders.values()].filter((row) => matchesOrderWhere(row, where));
        const result: Record<string, number | null> = {};
        if (sum.totalCents) {
          result.totalCents = rows.reduce((total, row) => total + row.totalCents, 0);
        }
        return { _sum: result };
      },
    },

    orderShipment: {
      async findUnique(args) {
        store.operations.push("orderShipment.findUnique");
        const where = args.where as { orderId?: string };
        const row = [...tables.orderShipments.values()].find((item) => item.orderId === where.orderId);
        return row ? { ...row } : null;
      },
      async upsert(args) {
        store.operations.push("orderShipment.upsert");
        const where = args.where as { orderId: string };
        const existing = [...tables.orderShipments.values()].find((item) => item.orderId === where.orderId);
        if (existing) {
          merge(existing as unknown as Record<string, unknown>, args.update as Args);
          return { ...existing };
        }
        const data = args.create as Args;
        const row: OrderShipmentRow = {
          id: randomUUID(),
          orderId: String(data.orderId),
          carrierName: String(data.carrierName),
          trackingNumber: String(data.trackingNumber),
          trackingUrl: (data.trackingUrl as string | null) ?? null,
          status: String(data.status ?? "NOT_DISPATCHED"),
          dispatchedAt: (data.dispatchedAt as Date | null) ?? null,
          deliveredAt: (data.deliveredAt as Date | null) ?? null,
        };
        tables.orderShipments.set(row.id, row);
        return { ...row };
      },
      async update(args) {
        store.operations.push("orderShipment.update");
        const where = args.where as { orderId: string };
        const row = [...tables.orderShipments.values()].find((item) => item.orderId === where.orderId);
        if (!row) throw new PrismaKnownError("P2025", "order shipment not found");
        merge(row as unknown as Record<string, unknown>, args.data as Args);
        return { ...row };
      },
    },

    orderItem: {
      async findMany(args = {}) {
        store.operations.push("orderItem.findMany");
        const where = (args.where ?? {}) as { orderId?: string; productId?: string };
        const rows = [...tables.orderItems.values()]
          .filter((row) =>
            where.orderId ? row.orderId === where.orderId : true
          )
          .filter((row) => (where.productId ? row.productId === where.productId : true));
        return rows.map((row) => project(row, args.select as Args | undefined));
      },
      async aggregate(args = {}) {
        store.operations.push("orderItem.aggregate");
        const where = (args.where ?? {}) as { order?: Args };
        const orderWhere = where.order ?? {};
        const sum = (args._sum ?? {}) as Record<string, boolean>;
        let quantity: number | null = null;
        if (sum.quantity) {
          quantity = 0;
          for (const item of tables.orderItems.values()) {
            const order = tables.orders.get(item.orderId);
            if (!order || !matchesOrderWhere(order, orderWhere)) continue;
            quantity += item.quantity;
          }
        }
        return { _sum: { quantity } };
      },
    },

    payment: {
      async create(args) {
        store.operations.push("payment.create");
        const data = args.data as Args;
        assertPaymentUniques(
          {
            providerTransactionId: (data.providerTransactionId as string | null) ?? null,
            providerReference: (data.providerReference as string | null) ?? null,
          },
          /* ignoreId */ undefined
        );
        const row: PaymentRow = {
          id: randomUUID(),
          orderId: String(data.orderId),
          provider: String(data.provider ?? "PAYSTACK"),
          method: String(data.method ?? "MOBILE_MONEY"),
          status: String(data.status ?? "PENDING"),
          amountCents: Number(data.amountCents ?? 0),
          currency: String(data.currency ?? "KES"),
          providerTransactionId: (data.providerTransactionId as string | null) ?? null,
          providerReference: (data.providerReference as string | null) ?? null,
          customerReference: String(data.customerReference),
          payerReference: (data.payerReference as string | null) ?? null,
          metadata: data.metadata ?? null,
          failureCode: (data.failureCode as string | null) ?? null,
          failureReason: (data.failureReason as string | null) ?? null,
          rawCallbackPayload: data.rawCallbackPayload ?? null,
          retryCount: Number(data.retryCount ?? 0),
          paidAt: (data.paidAt as Date | null) ?? null,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        tables.payments.set(row.id, row);
        return project(row, args.select as Args | undefined);
      },
      async findMany(args = {}) {
        store.operations.push("payment.findMany");
        const where = args.where as Args | undefined;
        // Latest-first, matching the service's `orderBy: createdAt: "desc"`:
        // ties fall to the most recently inserted row (identifier strings in
        // the fake are no-op for creation order, so reverse-then-stable-sort).
        const rows = [...tables.payments.values()]
          .reverse()
          .filter((row) => matchesPaymentWhere(row, where))
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
        return rows.map((row) => project(row, args.select as Args | undefined));
      },
      async findFirst(args) {
        store.operations.push("payment.findFirst");
        const where = args.where as Args | undefined;
        const rows = [...tables.payments.values()]
          .reverse()
          .filter((row) => matchesPaymentWhere(row, where))
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
        const row = rows[0];
        return row ? project(row, args.select as Args | undefined) : null;
      },
      async findUnique(args) {
        store.operations.push("payment.findUnique");
        const where = (args.where ?? {}) as {
          id?: string;
          providerTransactionId?: string;
          providerReference?: string;
        };
        const row = [...tables.payments.values()].find(
          (candidate) =>
            (where.id !== undefined && candidate.id === where.id) ||
            (where.providerTransactionId !== undefined &&
              candidate.providerTransactionId === where.providerTransactionId) ||
            (where.providerReference !== undefined &&
              candidate.providerReference === where.providerReference)
        );
        return row ? project(row, args.select as Args | undefined) : null;
      },
      async updateMany(args) {
        store.operations.push("payment.updateMany");
        const where = args.where as Args | undefined;
        const data = args.data as Args;
        const matched = [...tables.payments.values()].filter((row) =>
          matchesPaymentWhere(row, where)
        );
        // Enforce the unique columns against the post-merge image, exactly as
        // Postgres evaluates them — P2002 mid-update rolls the caller back.
        for (const row of matched) {
          const nextTransactionId =
            data.providerTransactionId !== undefined
              ? (data.providerTransactionId as string | null)
              : row.providerTransactionId;
          const nextReference =
            data.providerReference !== undefined
              ? (data.providerReference as string | null)
              : row.providerReference;
          assertPaymentUniques(
            {
              providerTransactionId: nextTransactionId,
              providerReference: nextReference,
            },
            row.id
          );
        }
        for (const row of matched) {
          merge(row as unknown as Record<string, unknown>, data);
          row.updatedAt = new Date();
        }
        return { count: matched.length };
      },
    },

    paymentEvent: {
      async create(args) {
        store.operations.push("paymentEvent.create");
        const data = args.data as Args;
        const provider = String(data.provider);
        const providerEventId = String(data.providerEventId);
        for (const other of tables.paymentEvents.values()) {
          if (other.provider === provider && other.providerEventId === providerEventId) {
            throw new PrismaKnownError(
              "P2002",
              "Unique constraint failed on payment_events.provider, payment_events.provider_event_id"
            );
          }
        }
        const row: PaymentEventRow = {
          id: randomUUID(),
          paymentId: (data.paymentId as string | null) ?? null,
          provider,
          providerEventId,
          eventType: String(data.eventType),
          payloadHash: String(data.payloadHash),
          rawPayload: data.rawPayload ?? null,
          processingStatus: String(data.processingStatus ?? "RECEIVED"),
          processedAt: (data.processedAt as Date | null) ?? null,
          receivedAt: new Date(),
        };
        tables.paymentEvents.set(row.id, row);
        return { ...row };
      },
      async findUnique(args) {
        store.operations.push("paymentEvent.findUnique");
        const where = (args.where ?? {}) as {
          id?: string;
          provider_providerEventId?: { provider: string; providerEventId: string };
        };
        const row = [...tables.paymentEvents.values()].find(
          (candidate) =>
            (where.id !== undefined && candidate.id === where.id) ||
            (where.provider_providerEventId !== undefined &&
              candidate.provider === where.provider_providerEventId.provider &&
              candidate.providerEventId === where.provider_providerEventId.providerEventId)
        );
        return row ? { ...row } : null;
      },
      async updateMany(args) {
        store.operations.push("paymentEvent.updateMany");
        const where = (args.where ?? {}) as Args;
        let count = 0;
        for (const row of tables.paymentEvents.values()) {
          if (typeof where.provider === "string" && row.provider !== where.provider) continue;
          if (typeof where.providerEventId === "string" && row.providerEventId !== where.providerEventId)
            continue;
          if (typeof where.paymentId === "string" && row.paymentId !== where.paymentId) continue;
          if (typeof where.payloadHash === "string" && row.payloadHash !== where.payloadHash) continue;
          if (typeof where.processingStatus === "string" && row.processingStatus !== where.processingStatus) continue;
          merge(row as unknown as Record<string, unknown>, args.data as Args);
          count++;
        }
        return { count };
      },
    },

    user: {
      async findUnique(args) {
        store.operations.push("user.findUnique");
        const where = (args.where ?? {}) as { id?: string; email?: string };
        const row = [...tables.users.values()].find(
          (u) =>
            (where.id !== undefined && u.id === where.id) ||
            (where.email !== undefined && u.email === where.email)
        );
        return row ? project(row, args.select as Args | undefined) : null;
      },
    },

    // `logAuditEvent` and `notifyUser` both reach the global `prisma` client
    // rather than an injected handle, so these two delegates are how the
    // transition service's audit/notification fan-out becomes observable in a
    // test at all.
    auditLog: {
      async create(args) {
        store.operations.push("auditLog.create");
        const data = (args.data ?? {}) as Record<string, unknown>;
        const row: AuditLogRow = {
          id: nextId("audit"),
          action: String(data.action),
          actorId: (data.actorId as string | null) ?? null,
          actorEmail: (data.actorEmail as string | null) ?? null,
          targetType: (data.targetType as string | null) ?? null,
          targetId: (data.targetId as string | null) ?? null,
          metadata: data.metadata ?? null,
          ipAddress: (data.ipAddress as string | null) ?? null,
          createdAt: new Date(),
        };
        tables.auditLogs.set(row.id, row);
        return { ...row };
      },
    },

    notification: {
      async create(args) {
        store.operations.push("notification.create");
        const data = (args.data ?? {}) as Record<string, unknown>;
        const row: NotificationRow = {
          id: nextId("notif"),
          userId: String(data.userId),
          type: String(data.type),
          channel: String(data.channel ?? "IN_APP"),
          title: String(data.title ?? ""),
          body: String(data.body ?? ""),
          linkUrl: (data.linkUrl as string | null) ?? null,
          isRead: false,
          createdAt: new Date(),
        };
        tables.notifications.set(row.id, row);
        return { ...row };
      },
    },

    seller: {
      async findUnique(args) {
        store.operations.push("seller.findUnique");
        const where = (args.where ?? {}) as { id?: string; userId?: string };
        // Both lookups are real: the seller's owning user is resolved by `id`,
        // and the caller's own sellers row by `userId`.
        const row =
          where.id !== undefined
            ? tables.sellers.get(where.id)
            : where.userId !== undefined
              ? sellerByUserId(where.userId)
              : undefined;
        return row ? project(row, args.select as Args | undefined) : null;
      },
    },

    profile: {
      async findUnique(args) {
        store.operations.push("profile.findUnique");
        const row = tables.profiles.get((args.where as { userId: string }).userId);
        return row ? { ...row } : null;
      },
    },

    category: {
      async findUnique(args) {
        const slug = (args.where as { slug: string }).slug;
        for (const row of tables.categories.values()) {
          if (row.slug === slug) return { ...row };
        }
        return null;
      },
    },

    productImage: {
      async deleteMany(args) {
        store.operations.push("productImage.deleteMany");
        const productId = (args.where as { productId: string }).productId;
        let count = 0;
        for (const [id, row] of [...tables.productImages.entries()]) {
          if (row.productId !== productId) continue;
          tables.productImages.delete(id);
          count++;
        }
        return { count };
      },
    },

    productPriceTier: {
      async deleteMany(args) {
        store.operations.push("productPriceTier.deleteMany");
        const productId = (args.where as { productId: string }).productId;
        let count = 0;
        for (const [id, row] of [...tables.productPriceTiers.entries()]) {
          if (row.productId !== productId) continue;
          tables.productPriceTiers.delete(id);
          count++;
        }
        return { count };
      },
      async createMany(args) {
        store.operations.push("productPriceTier.createMany");
        const rows = (args.data ?? []) as Array<{ productId: string; minQuantity: number; unitPriceCents: number }>;
        for (const data of rows) {
          const row: ProductPriceTierRow = {
            id: nextId("tier"),
            productId: data.productId,
            minQuantity: data.minQuantity,
            unitPriceCents: data.unitPriceCents,
          };
          tables.productPriceTiers.set(row.id, row);
        }
        return { count: rows.length };
      },
    },

    wishlist: {
      async findUnique(args) {
        store.operations.push("wishlist.findUnique");
        const where = args.where as {
          id?: string;
          userId_productId?: { userId: string; productId: string };
        };
        for (const row of tables.wishlists.values()) {
          if (where.id !== undefined && row.id !== where.id) continue;
          if (where.userId_productId) {
            const key = where.userId_productId;
            if (row.userId !== key.userId || row.productId !== key.productId) continue;
          }
          return { ...row };
        }
        return null;
      },
      async create(args) {
        store.operations.push("wishlist.create");
        const data = args.data as { userId: string; productId: string };
        assertWishlistUnique(data.userId, data.productId);
        const row: WishlistRow = {
          id: nextId("wish"),
          userId: data.userId,
          productId: data.productId,
          createdAt: new Date(),
        };
        tables.wishlists.set(row.id, row);
        return { ...row };
      },
      async delete(args) {
        store.operations.push("wishlist.delete");
        const id = (args.where as { id: string }).id;
        const row = tables.wishlists.get(id);
        if (!row) throw new PrismaKnownError("P2025", "wishlist row to delete not found");
        tables.wishlists.delete(id);
        return { ...row };
      },
      async findMany(args = {}) {
        store.operations.push("wishlist.findMany");
        const userId = (args.where as { userId?: string } | undefined)?.userId;
        return [...tables.wishlists.values()]
          .filter((row) => (userId ? row.userId === userId : true))
          .map((row) => ({ ...row }));
      },
    },

    async $executeRaw(...args: unknown[]) {
      store.operations.push("$executeRaw");
      const key = extractAdvisoryLockKey(args);
      if (key !== null) {
        // Called outside a transaction: emulate a session-level acquire that
        // releases immediately — no production caller does this today.
        const token = {};
        await acquireAdvisoryLock(token, key);
        releaseAdvisoryLocks(token);
      }
      return 1;
    },

    async $transaction<T>(arg: ((tx: FakeMarketplaceStore) => Promise<T>) | Promise<unknown>[]) {
      store.operations.push("$transaction");
      if (Array.isArray(arg)) {
        // List form: the promises were created eagerly (mirroring how the
        // services build them) — just await them.
        await Promise.all(arg);
        return undefined as T;
      }
      if (store.beforeTransaction) {
        const hook = store.beforeTransaction;
        store.beforeTransaction = null;
        hook();
      }
      const snap = snapshot();
      const opCount = store.operations.length;
      const token = {};
      // Before-images of this transaction's own payment writes (see
      // bindTransaction). Undone on rollback INSTEAD of the wholesale snapshot
      // restore for those tables, so a concurrent settlement is not clobbered.
      const undoLog: Array<() => void> = [];
      try {
        // The callback receives a bound view of the store whose `$executeRaw`
        // honors this transaction's advisory locks (see acquireAdvisoryLock).
        return await arg(bindTransaction(token, undoLog));
      } catch (error) {
        for (const undo of undoLog.reverse()) undo();
        restore(snap, PRECISE_ROLLBACK_TABLES);
        store.operations.length = opCount;
        throw error;
      } finally {
        // pg_advisory_xact_lock releases at COMMIT/ROLLBACK — so do these.
        releaseAdvisoryLocks(token);
      }
    },
  };

  // ─── Advisory lock emulation ────────────────────────────────────────────
  // `pg_advisory_xact_lock` serializes concurrent payment initiations of the
  // same order in production. Node is single-threaded, so the emulation uses
  // a queue-yield spin: the contender keeps yielding until the holder's
  // transaction finishes (its locks release in `finally` above) — which is
  // exactly Postgres's blocking semantics, observed by tests as one clean
  // serialization instead of two overlapping transactions.
  const advisoryLocks = new Map<string, object>();

  async function acquireAdvisoryLock(token: object, key: string): Promise<void> {
    while (advisoryLocks.has(key) && advisoryLocks.get(key) !== token) {
      await new Promise((resolve) => setImmediate(resolve));
    }
    advisoryLocks.set(key, token);
  }

  function releaseAdvisoryLocks(token: object): void {
    for (const [key, owner] of [...advisoryLocks.entries()]) {
      if (owner === token) advisoryLocks.delete(key);
    }
  }

  /**
   * The tx-scoped view handed to transaction callbacks. Everything forwards
   * to the root store except `$executeRaw` (lock-aware, bound to this
   * transaction's token), `$transaction` (nested calls start a fresh
   * transaction scope, as Prisma's nested-transaction support would), and
   * the payment/paymentEvent delegates, which are WRITE-TRACKED: their
   * before-images feed `undoLog`, so a rollback undoes exactly this
   * transaction's financial writes instead of the wholesale `restore(snap)`
   * — which would also erase a CONCURRENT transaction's committed settlement
   * (e.g. the duplicate-callback race, where the loser's event insert hits
   * P2002 and rolls back an empty log, leaving the winner's commit intact).
   * The other tables keep the legacy snapshot/restore semantics the existing
   * suites are built and verified on.
   */
  function bindTransaction(token: object, undoLog: Array<() => void>): FakeMarketplaceStore {
    return new Proxy(store, {
      get(target, property, receiver) {
        if (property === "$executeRaw") {
          return async (...args: unknown[]) => {
            store.operations.push("$executeRaw");
            const key = extractAdvisoryLockKey(args);
            if (key !== null) await acquireAdvisoryLock(token, key);
            return 1;
          };
        }
        if (property === "$transaction") {
          return (nested: ((tx: FakeMarketplaceStore) => Promise<unknown>) | Promise<unknown>[]) =>
            store.$transaction(nested);
        }
        if (property === "payment") {
          return instrumentWrites(tables.payments, store.payment, matchesPaymentWhere, undoLog);
        }
        if (property === "paymentEvent") {
          return instrumentWrites(
            tables.paymentEvents,
            store.paymentEvent,
            (row, where) => {
              if (!where) return true;
              if (typeof where.provider === "string" && row.provider !== where.provider) return false;
              if (typeof where.providerEventId === "string" && row.providerEventId !== where.providerEventId)
                return false;
              if (typeof where.paymentId === "string" && row.paymentId !== where.paymentId) return false;
              return true;
            },
            undoLog
          );
        }
        return Reflect.get(target, property, receiver);
      },
    }) as FakeMarketplaceStore;
  }

  return store;
}

const LOGGED_MUTATORS = new Set(["create", "update", "updateMany", "delete", "deleteMany"]);

/** Tables rolled back via the per-transaction undo log, not the snapshot. */
const PRECISE_ROLLBACK_TABLES: ReadonlySet<keyof Tables> = new Set(["payments", "paymentEvents"]);

/**
 * Wraps one delegate so every mutating call records an undo closure
 * (post-create delete for `create`; pre-image restore for the rest) on the
 * transaction's log. Read methods pass straight through.
 */
function instrumentWrites<Row extends { id: string }>(
  table: Map<string, Row>,
  delegate: Record<string, unknown>,
  matches: (row: Row, where: Args | undefined) => boolean,
  undoLog: Array<() => void>
): Record<string, unknown> {
  return new Proxy(delegate, {
    get(target, property: string, receiver) {
      const original = Reflect.get(target, property, receiver) as (...args: unknown[]) => unknown;
      if (typeof original !== "function" || !LOGGED_MUTATORS.has(property)) return original;
      return async (args?: Args) => {
        if (property === "create") {
          const created = (await original(args)) as { id?: string } | undefined;
          if (created?.id) {
            const id = created.id;
            undoLog.push(() => table.delete(id));
          }
          return created;
        }
        const beforeImages = [...table.values()]
          .filter((row) => matches(row, (args?.where ?? undefined) as Args | undefined))
          .map((row) => structuredClone(row));
        const result = await original(args);
        undoLog.push(() => {
          for (const image of beforeImages) table.set(image.id, image);
        });
        return result;
      };
    },
  });
}

/**
 * Reads the lock key out of a tagged-template `$executeRaw` call
 * (`tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${orderId}))``):
 * the first interpolated value is the key. Returns null for anything that is
 * not an advisory-lock statement.
 */
function extractAdvisoryLockKey(args: unknown[]): string | null {
  const first = args[0];
  let text = "";
  if (typeof first === "string") text = first;
  else if (Array.isArray(first)) text = first.join(" ");
  else if (first && typeof first === "object" && "raw" in first) {
    text = ((first as { raw?: unknown[] }).raw ?? []).join(" ");
  }
  if (!text.includes("pg_advisory_xact_lock")) return null;
  return String(args[1]);
}

/** Casts the fake onto the Prisma-shaped interfaces the services expect. */
export function asCartStore(store: FakeMarketplaceStore): CartStore {
  return store as unknown as CartStore;
}

export function asOrderStore(
  store: FakeMarketplaceStore
): OrderStore & TransactionalOrderStore {
  return store as unknown as OrderStore & TransactionalOrderStore;
}

// ─── Seed helpers ──────────────────────────────────────────────────────────

/**
 * Seeds a `users` row. `notifyUser` looks the recipient up to decide whether to
 * email them, so a cancellation test that wants to observe a notification needs
 * a real user row with an address.
 */
export function seedUser(
  store: FakeMarketplaceStore,
  overrides: Partial<UserRow> & { id: string }
): UserRow {
  const row: UserRow = {
    id: overrides.id,
    email: overrides.email ?? `${overrides.id}@example.com`,
    role: overrides.role ?? "BUYER",
  };
  store.tables.users.set(row.id, row);
  return row;
}

export function seedCategory(
  store: FakeMarketplaceStore,
  slugOrOverrides: string | { name?: string; slug?: string } = "electronics"
): CategoryRow {
  const slug = typeof slugOrOverrides === "string" ? slugOrOverrides : slugOrOverrides.slug ?? "electronics";
  const name = typeof slugOrOverrides === "string" ? slugOrOverrides : slugOrOverrides.name ?? slug;
  const row: CategoryRow = { id: nextId("cat"), name, slug };
  store.tables.categories.set(row.id, row);
  return row;
}

export function seedSeller(
  store: FakeMarketplaceStore,
  overrides: Partial<SellerRow> & { userId: string }
): SellerRow {
  const row: SellerRow = {
    id: overrides.id ?? nextId("seller"),
    userId: overrides.userId,
    businessName: overrides.businessName ?? "Test Shop",
    slug: overrides.slug ?? `shop-${randomUUID().slice(0, 8)}`,
    county: overrides.county ?? "Nairobi",
    verificationStatus: overrides.verificationStatus ?? "VERIFIED",
  };
  store.tables.sellers.set(row.id, row);
  return row;
}

export function seedProduct(
  store: FakeMarketplaceStore,
  overrides: Partial<ProductRow> & { sellerId: string; ownerId: string; categoryId: string }
): ProductRow {
  const row: ProductRow = {
    id: overrides.id ?? randomUUID(),
    sellerId: overrides.sellerId,
    ownerId: overrides.ownerId,
    categoryId: overrides.categoryId,
    supplierProductId: overrides.supplierProductId ?? null,
    inventorySource: overrides.inventorySource ?? "OWN_STOCK",
    stockAvailability: overrides.stockAvailability ?? null,
    stockConfirmedAt: overrides.stockConfirmedAt ?? null,
    title: overrides.title ?? "Test listing",
    slug: overrides.slug ?? `test-listing-${randomUUID().slice(0, 8)}`,
    description: overrides.description ?? "A listing used by the test suite.",
    priceCents: overrides.priceCents ?? 150_000,
    priceTiers: overrides.priceTiers ?? [],
    isNegotiable: overrides.isNegotiable ?? false,
    condition: overrides.condition ?? "GOOD",
    brand: overrides.brand ?? null,
    quantity: overrides.quantity ?? 5,
    contactPreference: overrides.contactPreference ?? "ANY",
    county: overrides.county ?? "Nairobi",
    subCounty: overrides.subCounty ?? null,
    status: overrides.status ?? "ACTIVE",
    viewCount: overrides.viewCount ?? 0,
    favoriteCount: overrides.favoriteCount ?? 0,
    isFeatured: overrides.isFeatured ?? false,
    publishedAt: overrides.publishedAt ?? new Date(),
    createdAt: overrides.createdAt ?? new Date(),
    updatedAt: overrides.updatedAt ?? new Date(),
  };
  store.tables.products.set(row.id, row);
  // Product price tiers are a separate Prisma relation/table. Keep the fake
  // database representation aligned with that relation instead of relying
  // on the convenience property stored on the seed row.
  for (const tier of row.priceTiers ?? []) {
    const tierRow: ProductPriceTierRow = {
      id: nextId("tier"),
      productId: row.id,
      minQuantity: tier.minQuantity,
      unitPriceCents: tier.unitPriceCents,
    };
    store.tables.productPriceTiers.set(tierRow.id, tierRow);
  }
  return row;
}

export function seedProfile(
  store: FakeMarketplaceStore,
  userId: string,
  fullName = "Emmanuel Yegon"
): ProfileRow {
  const row: ProfileRow = { userId, fullName, county: "Uasin Gishu" };
  store.tables.profiles.set(userId, row);
  return row;
}

export function seedCartItem(
  store: FakeMarketplaceStore,
  userId: string,
  productId: string,
  quantity = 1
): CartItemRow {
  const row: CartItemRow = {
    id: nextId("cart"),
    userId,
    productId,
    quantity,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  store.tables.cartItems.set(row.id, row);
  return row;
}

/**
 * Seeds a `payments` row directly (bypassing `payment.create` on purpose:
 * fixtures describe HISTORY — e.g. a PROCESSING attempt from an earlier
 * request — and must not trip the operation log or unique assertions for
 * rows a scenario deliberately duplicates).
 */
export function seedPayment(
  store: FakeMarketplaceStore,
  overrides: Partial<PaymentRow> & { orderId: string; customerReference: string }
): PaymentRow {
  const row: PaymentRow = {
    id: overrides.id ?? randomUUID(),
    orderId: overrides.orderId,
    provider: overrides.provider ?? "PAYSTACK",
    method: overrides.method ?? "MOBILE_MONEY",
    status: overrides.status ?? "PROCESSING",
    amountCents: overrides.amountCents ?? 100_000,
    currency: overrides.currency ?? "KES",
    providerTransactionId: overrides.providerTransactionId ?? null,
    providerReference: overrides.providerReference ?? null,
    customerReference: overrides.customerReference,
    payerReference: overrides.payerReference ?? "254712345678",
    metadata: overrides.metadata ?? { paystack: { initialization: "accepted" } },
    failureCode: overrides.failureCode ?? null,
    failureReason: overrides.failureReason ?? null,
    rawCallbackPayload: overrides.rawCallbackPayload ?? null,
    retryCount: overrides.retryCount ?? 0,
    paidAt: overrides.paidAt ?? null,
    createdAt: overrides.createdAt ?? new Date(),
    updatedAt: overrides.updatedAt ?? new Date(),
  };
  store.tables.payments.set(row.id, row);
  return row;
}

export function seedSupplier(
  store: FakeMarketplaceStore,
  overrides?: Partial<SupplierRow>
): SupplierRow {
  const row: SupplierRow = {
    id: overrides?.id ?? randomUUID(),
    name: overrides?.name ?? "Nairobi Direct Supplies",
    slug: overrides?.slug ?? "nairobi-direct-supplies",
    region: overrides?.region ?? "KENYA",
    countryCode: overrides?.countryCode ?? "KE",
    status: overrides?.status ?? "APPROVED",
    contactEmail: overrides?.contactEmail ?? "info@nairobisupplies.co.ke",
    contactPhone: overrides?.contactPhone ?? "+254700000000",
    websiteUrl: overrides?.websiteUrl ?? "https://nairobisupplies.co.ke",
    notes: overrides?.notes ?? "Verified Kenyan dropshipping supplier",
    approvedAt: overrides?.approvedAt ?? new Date(),
    legalName: overrides?.legalName ?? "Nairobi Direct Supplies Ltd",
    registrationNumber: overrides?.registrationNumber ?? "PVT-123456",
    deliveryCounties: overrides?.deliveryCounties ?? ["Nairobi"],
    returnTerms: overrides?.returnTerms ?? "Seven-day return window",
    paymentTerms: overrides?.paymentTerms ?? "Prepaid before dispatch",
    paymentResponsibility: overrides?.paymentResponsibility ?? "SELLER",
    commercialTermsVerifiedAt: overrides?.commercialTermsVerifiedAt ?? new Date(),
    createdAt: overrides?.createdAt ?? new Date(),
    updatedAt: overrides?.updatedAt ?? new Date(),
  };
  store.tables.suppliers.set(row.id, row);
  return row;
}

export function seedSupplierProduct(
  store: FakeMarketplaceStore,
  overrides: Partial<SupplierProductRow> & { supplierId: string }
): SupplierProductRow {
  const row: SupplierProductRow = {
    id: overrides.id ?? randomUUID(),
    supplierId: overrides.supplierId,
    externalProductId: overrides.externalProductId ?? null,
    title: overrides.title ?? "Wireless Bluetooth Earbuds",
    description: overrides.description ?? "High quality wireless earbuds with noise cancellation.",
    sku: overrides.sku ?? "SKU-EARBUDS-01",
    sourceUrl: overrides.sourceUrl ?? "https://nairobisupplies.co.ke/p/earbuds",
    imageUrl: overrides.imageUrl ?? "https://example.com/earbuds.jpg",
    costMinor: overrides.costMinor ?? 150_000,
    currency: overrides.currency ?? "KES",
    availableQuantity: overrides.availableQuantity !== undefined ? overrides.availableQuantity : 50,
    isActive: overrides.isActive ?? true,
    lastSyncedAt: overrides.lastSyncedAt ?? new Date(),
    deliveryChargeMinor: overrides.deliveryChargeMinor !== undefined ? overrides.deliveryChargeMinor : 0,
    approvalStatus: overrides.approvalStatus ?? "APPROVED",
    stockStatus: overrides.stockStatus ?? "IN_STOCK",
    stockVerifiedAt: overrides.stockVerifiedAt !== undefined ? overrides.stockVerifiedAt : (overrides.lastSyncedAt ?? new Date()),
    verificationMethod: overrides.verificationMethod ?? "MANUAL",
    costStatus: overrides.costStatus ?? "CONFIRMED",
    costVerifiedAt: overrides.costVerifiedAt ?? new Date(),
    deliveryChargeVerifiedAt: overrides.deliveryChargeVerifiedAt ?? new Date(),
    manualRefreshRequired: overrides.manualRefreshRequired ?? false,
    createdAt: overrides.createdAt ?? new Date(),
    updatedAt: overrides.updatedAt ?? new Date(),
  };
  store.tables.supplierProducts.set(row.id, row);
  return row;
}
