import "server-only";
import { NON_DEMO_LISTING } from "@/lib/catalog/demo-listings";
import { prisma } from "@/lib/prisma";
import { PUBLIC_PRODUCT_SELECT, toPublicProduct } from "@/lib/catalog/public-product";

import { storefrontSlug } from "./storefront-slug";

export async function getPublicStorefront(slug: string) {
  const id = slug.match(/--([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/i)?.[1];
  const seller = await prisma.seller.findFirst({
    where: {
      ...(id ? { id } : { slug }),
      OR: [{ verificationStatus: "VERIFIED" }, { user: { role: { in: ["ADMIN", "SUPER_ADMIN"] } } }],
      user: { isActive: true, isBanned: false },
    },
    select: { id: true, businessName: true, verificationStatus: true, user: { select: { role: true, isActive: true, isBanned: true } }, logoUrl: true, county: true, ratingAverage: true, ratingCount: true },
  });
  if (!seller || !seller.user.isActive || seller.user.isBanned || (seller.verificationStatus !== "VERIFIED" && !["ADMIN", "SUPER_ADMIN"].includes(seller.user.role))) return null;
  const canonicalSlug = storefrontSlug(seller.businessName, seller.id);
  const products = await prisma.product.findMany({
    where: { sellerId: seller.id, status: "ACTIVE", ...NON_DEMO_LISTING, seller: { user: { isActive: true, isBanned: false }, OR: [{ verificationStatus: "VERIFIED" }, { user: { role: { in: ["ADMIN", "SUPER_ADMIN"] } } }] }, category: { isActive: true, slug: { notIn: ["vehicles", "property"] } } },
    select: PUBLIC_PRODUCT_SELECT,
    orderBy: [{ publishedAt: "desc" }, { id: "asc" }],
    take: 100,
  });
  return { seller, canonicalSlug, listings: products.map(toPublicProduct) };
}
