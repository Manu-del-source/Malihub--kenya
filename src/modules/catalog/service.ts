import "server-only";
import { logServerError } from "@/lib/safe-log";
import { prisma } from "@/lib/prisma";
import { productDetailPath, slugify } from "@/utils";
import { notifyUser } from "@/modules/notifications";
import type { ListingInput } from "@/lib/validations/listing";
import type { Prisma, ReportReason } from "@prisma/client";

const RECENT_INQUIRY_SELECT = {
  id: true,
  lastMessageAt: true,
  buyer: { select: { profile: { select: { fullName: true } } } },
  product: { select: { title: true, slug: true } },
} satisfies Prisma.ChatSelect;

export type RecentInquiry = Prisma.ChatGetPayload<{ select: typeof RECENT_INQUIRY_SELECT }>;

export class ListingServiceError extends Error {}

/**
 * Resolves the effective inventory fields for a listing write.
 *
 * OWN_STOCK keeps the historic contract: the exact quantity is required and
 * defaults to 1 when an older API client omits it (the pre-existing
 * `quantity @default(1)` behaviour). SUPPLIER_STOCK records0 — "exact count
 * unknown" — unless a real positive count was provided, and always carries an
 * availability. A supplier listing's confirmation is stamped at creation (the
 * seller is asserting availability right now); conversions through the
 * dedicated dashboard action deliberately leave it unset until confirmed.
 */
function resolveInventoryFields(input: ListingInput) {
  const inventorySource = input.inventorySource ?? "OWN_STOCK";
  if (inventorySource === "SUPPLIER_STOCK") {
    const quantity =
      typeof input.quantity === "number" && Number.isInteger(input.quantity) && input.quantity > 0
        ? input.quantity
        : 0;
    return {
      inventorySource,
      quantity,
      stockAvailability: input.stockAvailability ?? null,
      stockConfirmedAt: new Date(),
    } as const;
  }
  return {
    inventorySource,
    quantity: Math.max(1, Math.trunc(input.quantity ?? 1)),
    stockAvailability: null,
    stockConfirmedAt: null,
  } as const;
}

/** Private supplier fields live on their own table — never on `products`. */
async function writeSupplierDetail(
  db: Prisma.TransactionClient,
  productId: string,
  input: ListingInput
) {
  const supplierName = input.supplierName?.trim() || null;
  const supplierContact = input.supplierContact?.trim() || null;
  const supplierReferenceCode = input.supplierReferenceCode?.trim() || null;
  const purchasePriceCents =
    typeof input.supplierPurchasePriceCents === "number" && input.supplierPurchasePriceCents > 0
      ? Math.trunc(input.supplierPurchasePriceCents)
      : null;

  const hasAny = supplierName || supplierContact || supplierReferenceCode || purchasePriceCents != null;
  if (!hasAny) {
    // Don't leave empty private rows behind when the seller clears the fields.
    await db.listingSupplierDetail.deleteMany({ where: { productId } });
    return;
  }

  await db.listingSupplierDetail.upsert({
    where: { productId },
    create: {
      productId,
      supplierName,
      supplierContact,
      supplierReferenceCode,
      purchasePriceCents,
    },
    update: { supplierName, supplierContact, supplierReferenceCode, purchasePriceCents },
  });
}

async function assertOwnership(productId: string, ownerId: string) {
  const product = await prisma.product.findUnique({
    where: { id: productId },
    select: { id: true, ownerId: true, sellerId: true },
  });
  if (!product || product.ownerId !== ownerId) {
    throw new ListingServiceError("Listing not found or you don't have access to it.");
  }
  return product;
}

export async function createListing(
  ownerId: string,
  sellerId: string,
  input: ListingInput
) {
  const category = await prisma.category.findUnique({
    where: { slug: input.categorySlug },
    select: { id: true },
  });
  if (!category) throw new ListingServiceError("Select a valid category.");

  const isPublishing = input.status === "ACTIVE";
  const inventory = resolveInventoryFields(input);

  return prisma.$transaction(async (tx) => {
    const product = await tx.product.create({
      data: {
        ownerId,
        sellerId,
        categoryId: category.id,
        title: input.title,
        slug: slugify(input.title),
        description: input.description,
        priceCents: input.priceCents,
        priceTiers: { create: input.priceTiers },
        isNegotiable: input.isNegotiable,
        condition: input.condition,
        brand: input.brand || null,
        size: input.size || null,
        sizeSystem: input.sizeSystem || null,
        availableSizes: input.availableSizes || null,
        packSize: input.packSize || null,
        quantity: inventory.quantity,
        inventorySource: inventory.inventorySource,
        stockAvailability: inventory.stockAvailability,
        stockConfirmedAt: inventory.stockConfirmedAt,
        contactPreference: input.contactPreference,
        county: input.county,
        subCounty: input.town,
        status: isPublishing ? "ACTIVE" : "DRAFT",
        publishedAt: isPublishing ? new Date() : null,
        images: {
          create: input.images.map((img, index) => ({
            url: img.url,
            cloudinaryId: img.cloudinaryId,
            sortOrder: index,
            isPrimary: index === 0,
          })),
        },
      },
      include: { images: true, category: true },
    });
    if (inventory.inventorySource === "SUPPLIER_STOCK") {
      await writeSupplierDetail(tx, product.id, input);
    }
    return product;
  });
}

export async function updateListing(
  productId: string,
  ownerId: string,
  input: ListingInput
) {
  await assertOwnership(productId, ownerId);

  const category = await prisma.category.findUnique({
    where: { slug: input.categorySlug },
    select: { id: true },
  });
  if (!category) throw new ListingServiceError("Select a valid category.");

  const existing = await prisma.product.findUniqueOrThrow({
    where: { id: productId },
    select: {
      status: true,
      publishedAt: true,
      inventorySource: true,
      stockAvailability: true,
      stockConfirmedAt: true,
      quantity: true,
    },
  });
  const isPublishing = input.status === "ACTIVE";
  // Only DRAFT/ACTIVE are settable from the edit form — publishing for the
  // first time stamps publishedAt; re-saving an already-published listing
  // (e.g. a price edit) doesn't reset it.
  const nextStatus = isPublishing ? "ACTIVE" : existing.status === "ACTIVE" ? "ACTIVE" : "DRAFT";

  const inventory = resolveInventoryFields(input);
  // A supplier listing keeps its last confirmation across routine edits (a
  // price change does not re-verify stock), but choosing a NEW availability —
  // including switching this listing onto supplier stock — is an explicit
  // assertion of current availability and refreshes the 48h window. Converting
  // back to own stock clears availability/confirmation entirely.
  const availabilityChanged =
    inventory.stockAvailability !== existing.stockAvailability;
  const stockConfirmedAt =
    inventory.inventorySource !== "SUPPLIER_STOCK"
      ? null
      : availabilityChanged
        ? new Date()
        : existing.stockConfirmedAt;

  return prisma.$transaction(async (tx: Prisma.TransactionClient) => {
    // Replace image and tier sets atomically with the listing update.
    await tx.productImage.deleteMany({ where: { productId } });
    await tx.productPriceTier.deleteMany({ where: { productId } });
    if (input.priceTiers.length) {
      await tx.productPriceTier.createMany({
        data: input.priceTiers.map((tier) => ({ productId, ...tier })),
      });
    }

    const product = await tx.product.update({
      where: { id: productId },
      data: {
        categoryId: category.id,
        title: input.title,
        description: input.description,
        priceCents: input.priceCents,
        isNegotiable: input.isNegotiable,
        condition: input.condition,
        brand: input.brand || null,
        size: input.size || null,
        sizeSystem: input.sizeSystem || null,
        availableSizes: input.availableSizes || null,
        packSize: input.packSize || null,
        quantity: inventory.quantity,
        inventorySource: inventory.inventorySource,
        stockAvailability: inventory.stockAvailability,
        stockConfirmedAt,
        contactPreference: input.contactPreference,
        county: input.county,
        subCounty: input.town,
        status: nextStatus,
        publishedAt: existing.publishedAt ?? (nextStatus === "ACTIVE" ? new Date() : null),
        images: {
          create: input.images.map((img, index) => ({
            url: img.url,
            cloudinaryId: img.cloudinaryId,
            sortOrder: index,
            isPrimary: index === 0,
          })),
        },
      },
      include: { images: true, category: true },
    });

    if (inventory.inventorySource === "SUPPLIER_STOCK") {
      await writeSupplierDetail(tx, productId, input);
    } else {
      await tx.listingSupplierDetail.deleteMany({ where: { productId } });
    }
    return product;
  });
}

/** Soft delete — status flips to REMOVED rather than an actual row delete,
 * so order history / reviews referencing this listing never orphan (see
 * ARCHITECTURE.md §6). */
export async function deleteListing(productId: string, ownerId: string) {
  await assertOwnership(productId, ownerId);
  await prisma.product.update({ where: { id: productId }, data: { status: "REMOVED" } });
}

export async function archiveListing(productId: string, ownerId: string) {
  await assertOwnership(productId, ownerId);
  await prisma.product.update({ where: { id: productId }, data: { status: "ARCHIVED" } });
}

export async function unarchiveListing(productId: string, ownerId: string) {
  await assertOwnership(productId, ownerId);
  await prisma.product.update({
    where: { id: productId },
    data: { status: "ACTIVE", publishedAt: new Date() },
  });
}

export async function markListingSold(productId: string, ownerId: string) {
  await assertOwnership(productId, ownerId);
  const product = await prisma.product.update({
    where: { id: productId },
    data: { status: "SOLD" },
    select: { title: true, slug: true },
  });

  const favoriters = await prisma.wishlist.findMany({
    where: { productId },
    select: { userId: true },
  });
  await Promise.all(
    favoriters.map((f: { userId: string }) =>
      notifyUser({
        userId: f.userId,
        type: "LISTING_SOLD",
        title: "A saved listing just sold",
        body: `"${product.title}" — one of your favorites — has been marked as sold.`,
        linkUrl: productDetailPath(product.slug),
      }).catch((error) => logServerError("Failed to send LISTING_SOLD notification", error))
    )
  );
}

export async function duplicateListing(productId: string, ownerId: string) {
  const original = await prisma.product.findUnique({
    where: { id: productId },
    include: {
      images: true,
      priceTiers: true,
      // Private sourcing details follow the duplicate — it sources from the
      // same supplier — but are never read by buyer-facing code.
      supplierDetail: true,
    },
  });
  if (!original || original.ownerId !== ownerId) {
    throw new ListingServiceError("Listing not found or you don't have access to it.");
  }

  return prisma.$transaction(async (tx) => {
    const duplicate = await tx.product.create({
      data: {
        ownerId: original.ownerId,
        sellerId: original.sellerId,
        categoryId: original.categoryId,
        title: original.title,
        slug: slugify(original.title),
        description: original.description,
        priceCents: original.priceCents,
        priceTiers: { create: original.priceTiers.map(({ minQuantity, unitPriceCents }) => ({ minQuantity, unitPriceCents })) },
        isNegotiable: original.isNegotiable,
        condition: original.condition,
        brand: original.brand,
        size: original.size,
        sizeSystem: original.sizeSystem,
        availableSizes: original.availableSizes,
        packSize: original.packSize,
        quantity: original.quantity,
        inventorySource: original.inventorySource,
        stockAvailability: original.stockAvailability,
        // A duplicate is a fresh DRAFT: the 48h confirmation window does not
        // carry over — availability must be reconfirmed before it sells.
        stockConfirmedAt: null,
        contactPreference: original.contactPreference,
        county: original.county,
        subCounty: original.subCounty,
        status: "DRAFT",
        images: {
          create: original.images.map((img: { url: string; cloudinaryId: string }, index: number) => ({
            url: img.url,
            cloudinaryId: img.cloudinaryId,
            sortOrder: index,
            isPrimary: index === 0,
          })),
        },
      },
      include: { images: true, category: true },
    });

    if (original.supplierDetail) {
      const { supplierName, supplierContact, supplierReferenceCode, purchasePriceCents, currency } =
        original.supplierDetail;
      await tx.listingSupplierDetail.create({
        data: {
          productId: duplicate.id,
          supplierName,
          supplierContact,
          supplierReferenceCode,
          purchasePriceCents,
          currency,
        },
      });
    }
    return duplicate;
  });
}

const VIEW_DEDUPE_WINDOW_MINUTES = 30;

/** Logs a view + bumps the fast counter, deduped per logged-in viewer
 * within a time window. Anonymous views are deduped client-side instead
 * (see components/marketplace/view-tracker.tsx) since there's no reliable
 * server-side identity to key off without fingerprinting. */
export async function recordListingView(productId: string, viewerId: string | null) {
  if (viewerId) {
    const recent = await prisma.listingView.findFirst({
      where: {
        productId,
        viewerId,
        createdAt: { gte: new Date(Date.now() - VIEW_DEDUPE_WINDOW_MINUTES * 60_000) },
      },
      select: { id: true },
    });
    if (recent) return;
  }

  await prisma.$transaction([
    prisma.listingView.create({ data: { productId, viewerId } }),
    prisma.product.update({ where: { id: productId }, data: { viewCount: { increment: 1 } } }),
  ]);
}

export async function toggleFavorite(userId: string, productId: string) {
  // Resolve the listing first so a forged/stale id fails with a clean 400
  // instead of a foreign-key error, and the notification below can read the
  // title without a second lookup.
  const product = await prisma.product.findUnique({
    where: { id: productId },
    select: { title: true, slug: true, ownerId: true },
  });
  if (!product) {
    throw new ListingServiceError("That listing no longer exists.");
  }

  const existing = await prisma.wishlist.findUnique({
    where: { userId_productId: { userId, productId } },
    select: { id: true },
  });

  if (existing) {
    await prisma.$transaction([
      prisma.wishlist.delete({ where: { id: existing.id } }),
      prisma.product.update({ where: { id: productId }, data: { favoriteCount: { decrement: 1 } } }),
    ]);
    return { favorited: false };
  }

  await prisma.$transaction([
    prisma.wishlist.create({ data: { userId, productId } }),
    prisma.product.update({ where: { id: productId }, data: { favoriteCount: { increment: 1 } } }),
  ]);

  // Fire-and-forget: notify the listing owner, but never let a
  // notification failure break the favorite action itself.
  if (product.ownerId !== userId) {
    notifyUser({
      userId: product.ownerId,
      type: "NEW_FAVORITE",
      title: "Someone favorited your listing",
      body: `Your listing "${product.title}" was just saved to a buyer's favorites.`,
      linkUrl: productDetailPath(product.slug),
    }).catch((error) => logServerError("Failed to send NEW_FAVORITE notification", error));
  }

  return { favorited: true };
}

export async function createReport(
  reporterId: string,
  productId: string,
  reason: ReportReason,
  details?: string
) {
  await prisma.report.create({
    data: { reporterId, productId, reason, details: details || null },
  });
}

export async function getSellerStats(userId: string) {
  const seller = await prisma.seller.findUnique({
    where: { userId },
    select: { id: true },
  });
  if (!seller) {
    throw new ListingServiceError("No seller profile found for this account.");
  }
  const sellerId = seller.id;

  const [totalListings, activeListings, drafts, sold, viewsAgg, recentInquiries] =
    await Promise.all([
      prisma.product.count({ where: { sellerId, status: { not: "REMOVED" } } }),
      prisma.product.count({ where: { sellerId, status: "ACTIVE" } }),
      prisma.product.count({ where: { sellerId, status: "DRAFT" } }),
      prisma.product.count({ where: { sellerId, status: "SOLD" } }),
      prisma.product.aggregate({
        where: { sellerId, status: { not: "REMOVED" } },
        _sum: { viewCount: true },
      }),
      // Chat.sellerId points at the seller's *User* row (a person can chat
      // as a seller without a Seller business profile existing yet), not
      // at Seller.id — hence querying by `userId` here, not `sellerId`.
      prisma.chat.findMany({
        where: { sellerId: userId },
        orderBy: { lastMessageAt: "desc" },
        take: 5,
        select: RECENT_INQUIRY_SELECT,
      }),
    ]);

  return {
    totalListings,
    activeListings,
    drafts,
    sold,
    totalViews: viewsAgg._sum.viewCount ?? 0,
    recentInquiries,
  };
}
