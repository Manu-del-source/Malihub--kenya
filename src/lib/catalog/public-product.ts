import "server-only";

import type { Prisma } from "@prisma/client";
import { storefrontSlug } from "./storefront-slug";
import type { ProductWithRelations } from "@/types";

/** Fields intentionally visible to marketplace visitors. Never include the
 * owner, supplier linkage, supplier costs, private supplier details
 * (listing_supplier_details), stock confirmation timestamps, or image
 * storage identifiers. */
export const PUBLIC_PRODUCT_SELECT = {
  id: true,
  isFeatured: true,
  publishedAt: true,
  slug: true,
  title: true,
  description: true,
  priceCents: true,
  priceTiers: { orderBy: { minQuantity: "asc" }, select: { minQuantity: true, unitPriceCents: true } },
  isNegotiable: true,
  condition: true,
  brand: true,
  size: true,
  sizeSystem: true,
  availableSizes: true,
  packSize: true,
  quantity: true,
  // Buyer-facing inventory state only. `stockConfirmedAt`, the private
  // supplier detail row and supplier costs are deliberately absent: an
  // availability label is what shoppers may see, never sourcing internals.
  inventorySource: true,
  stockAvailability: true,
  contactPreference: true,
  county: true,
  subCounty: true,
  status: true,
  favoriteCount: true,
  images: {
    orderBy: { sortOrder: "asc" },
    select: { id: true, url: true, sortOrder: true, isPrimary: true },
  },
  category: { select: { id: true, name: true, slug: true, iconName: true, imageUrl: true } },
  seller: {
    select: {
      id: true,
      businessName: true,
      slug: true,
      logoUrl: true,
      verificationStatus: true,
      ratingAverage: true,
      ratingCount: true,
      county: true,
    },
  },
} satisfies Prisma.ProductSelect;

export type PublicProductRow = Prisma.ProductGetPayload<{ select: typeof PUBLIC_PRODUCT_SELECT }>;

export type PublicProduct = Omit<ProductWithRelations, "images" | "category"> & {
  isFeatured: boolean;
  publishedAt: Date | null;
  images: Array<{ id: string; url: string; sortOrder: number; isPrimary: boolean }>;
  category: ProductWithRelations["category"] & {
    iconName: string | null;
    imageUrl: string | null;
  };
};

/** Construct the wire shape explicitly, including every nested relation. */
export function toPublicProduct(product: PublicProductRow): PublicProduct {
  return {
    id: product.id,
    isFeatured: product.isFeatured,
    publishedAt: product.publishedAt,
    slug: product.slug,
    title: product.title,
    description: product.description,
    priceCents: product.priceCents,
    priceTiers: product.priceTiers.map((tier) => ({ minQuantity: tier.minQuantity, unitPriceCents: tier.unitPriceCents })),
    isNegotiable: product.isNegotiable,
    condition: product.condition,
    brand: product.brand,
    size: product.size,
    sizeSystem: product.sizeSystem,
    availableSizes: product.availableSizes,
    packSize: product.packSize,
    quantity: product.quantity,
    inventorySource: product.inventorySource,
    stockAvailability: product.stockAvailability,
    contactPreference: product.contactPreference,
    county: product.county,
    subCounty: product.subCounty,
    status: product.status,
    favoriteCount: product.favoriteCount,
    images: product.images.map((image) => ({
      id: image.id,
      url: image.url,
      sortOrder: image.sortOrder,
      isPrimary: image.isPrimary,
    })),
    category: {
      id: product.category.id,
      name: product.category.name,
      slug: product.category.slug,
      iconName: product.category.iconName,
      imageUrl: product.category.imageUrl,
    },
    seller: {
      businessName: product.seller.businessName,
      slug: storefrontSlug(product.seller.businessName, product.seller.id),
      logoUrl: product.seller.logoUrl,
      verificationStatus: product.seller.verificationStatus,
      ratingAverage: Number(product.seller.ratingAverage),
      ratingCount: product.seller.ratingCount,
      county: product.seller.county,
    },
  };
}
