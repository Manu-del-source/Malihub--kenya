import { NON_DEMO_LISTING } from "@/lib/catalog/demo-listings";
import { logServerError } from "@/lib/safe-log";
import type { MetadataRoute } from "next";
import { prisma } from "@/lib/prisma";
import { storefrontSlug } from "@/lib/catalog/storefront-slug";
import { populatedCategorySlugs } from "@/lib/seo/catalog";
import { sitemapImageLocations } from "@/lib/seo/product-images";
import { productDetailPath } from "@/utils";

const BASE_URL = process.env.NEXT_PUBLIC_APP_URL ?? "https://www.malihubke.online";

/**
 * Generated at request time on ISR (see `revalidate` below) rather than at
 * build time, so newly published listings show up in the sitemap without a
 * full redeploy.
 */
export const revalidate = 3600; // 1 hour

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const staticRoutes: MetadataRoute.Sitemap = [
    { url: BASE_URL, changeFrequency: "daily", priority: 1 },
    { url: `${BASE_URL}/marketplace`, changeFrequency: "daily", priority: 0.9 },
    { url: `${BASE_URL}/seller-center`, changeFrequency: "monthly", priority: 0.7 },
    { url: `${BASE_URL}/become-a-supplier`, changeFrequency: "monthly", priority: 0.5 },
    { url: `${BASE_URL}/about`, changeFrequency: "monthly", priority: 0.5 },
    { url: `${BASE_URL}/contact`, changeFrequency: "monthly", priority: 0.5 },
    { url: `${BASE_URL}/support`, changeFrequency: "monthly", priority: 0.5 },
    { url: `${BASE_URL}/privacy`, changeFrequency: "yearly", priority: 0.2 },
    { url: `${BASE_URL}/terms`, changeFrequency: "yearly", priority: 0.2 },
  ];

  // The dynamic half of the sitemap needs the database, but this route is
  // **prerendered** (ISR), so those queries run during `next build` — which
  // made the whole deployment depend on the build machine being able to reach
  // Postgres. A database that is unreachable from CI, or not yet migrated,
  // would fail the build at "Generating static pages" and take the entire
  // deploy down with it. Degrade to the static routes instead: they are still
  // a valid sitemap, the next ISR revalidation (1h) regenerates the full one
  // once the database answers, and the failure is logged rather than swallowed.
  let categories: { id: string; slug: string; parentId: string | null }[] = [];
  let populatedCategories: { categoryId: string }[] = [];
  let products: { slug: string; updatedAt: Date; images: { url: string }[] }[] = [];
  let sellers: { id: string; businessName: string }[] = [];
  try {
    [categories, products, sellers, populatedCategories] = await Promise.all([
      prisma.category.findMany({
        where: { isActive: true, slug: { notIn: ["vehicles", "property"] } },
        select: { id: true, slug: true, parentId: true },
      }),
      prisma.product.findMany({
        where: {
          status: "ACTIVE",
          ...NON_DEMO_LISTING,
          category: { isActive: true, slug: { notIn: ["vehicles", "property"] } },
          OR: [
            { seller: { verificationStatus: "VERIFIED" } },
            { owner: { role: { in: ["ADMIN", "SUPER_ADMIN"] } } },
          ],
        },
        select: {
          slug: true, updatedAt: true,
          images: { select: { url: true }, orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }, { id: "asc" }] },
        },
        take: 45000, // Sitemap protocol cap is 50k URLs per file
        orderBy: { updatedAt: "desc" },
      }),
      prisma.seller.findMany({
        where: {
          OR: [{ verificationStatus: "VERIFIED" }, { user: { role: { in: ["ADMIN", "SUPER_ADMIN"] } } }],
          user: { isActive: true, isBanned: false },
          products: { some: { status: "ACTIVE", ...NON_DEMO_LISTING, category: { isActive: true, slug: { notIn: ["vehicles", "property"] } } } },
        },
        select: { id: true, businessName: true },
        take: 4000,
      }),
      prisma.product.groupBy({
        by: ["categoryId"],
        where: {
          status: "ACTIVE",
          ...NON_DEMO_LISTING,
          category: { isActive: true, slug: { notIn: ["vehicles", "property"] } },
          OR: [{ seller: { verificationStatus: "VERIFIED" } }, { owner: { role: { in: ["ADMIN", "SUPER_ADMIN"] } } }],
        },
      }),
    ]);
  } catch (error) {
    logServerError("[sitemap] database unavailable — serving static routes only", error);
  }

  const categoryRoutes: MetadataRoute.Sitemap = populatedCategorySlugs(categories, populatedCategories.map((c) => c.categoryId)).map((slug) => ({
    url: `${BASE_URL}/categories/${slug}`,
    changeFrequency: "daily",
    priority: 0.7,
  }));

  const productRoutes: MetadataRoute.Sitemap = products.map(
    (p) => ({
      url: `${BASE_URL}${productDetailPath(p.slug)}`,
      lastModified: p.updatedAt,
      images: sitemapImageLocations(p.images),
      changeFrequency: "weekly",
      priority: 0.6,
    })
  );

  return [...staticRoutes, ...categoryRoutes, ...productRoutes, ...sellers.map(seller => ({ url: `${BASE_URL}/sellers/${storefrontSlug(seller.businessName, seller.id)}`, changeFrequency: "weekly" as const }))].slice(0, 50000);
}
