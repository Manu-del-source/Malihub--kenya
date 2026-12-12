import type { Prisma } from "@prisma/client";
import { NON_DEMO_LISTING, isDemoListing } from "@/lib/catalog/demo-listings";
import { merchantAvailability } from "@/lib/inventory/supplier-stock";
import { productDetailPath } from "@/utils";

export const merchantProductWhere = {
  status: "ACTIVE",
  ...NON_DEMO_LISTING,
  priceCents: { gt: 0 },
  category: { isActive: true, slug: { notIn: ["vehicles", "property"] } },
  owner: { isActive: true, isBanned: false },
  seller: { user: { isActive: true, isBanned: false } },
  OR: [
    { seller: { verificationStatus: "VERIFIED" } },
    { owner: { role: { in: ["ADMIN", "SUPER_ADMIN"] } } },
  ],
  images: { some: {} },
} satisfies Prisma.ProductWhereInput;

export const merchantProductSelect = {
  id: true, slug: true, title: true, description: true, priceCents: true,
  quantity: true, inventorySource: true, stockAvailability: true, stockConfirmedAt: true,
  condition: true, brand: true, status: true,
  category: { select: { name: true, slug: true } },
  images: { select: { url: true }, orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }, { id: "asc" }] },
} satisfies Prisma.ProductSelect;

type MerchantProduct = Prisma.ProductGetPayload<{ select: typeof merchantProductSelect }>;

function clean(value: string): string {
  // XML 1.0 excludes these control characters and unpaired surrogates.
  return value.replace(/[^\u0009\u000A\u000D\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, "").trim();
}

function escapeXml(value: string): string {
  return clean(value).replace(/&/g, "&amp;").replace(/</g, "&lt;")
    .replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}

function tag(name: string, value: string): string {
  return `<g:${name}>${escapeXml(value)}</g:${name}>`;
}

function imageUrl(value: string): string | null {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

export function renderMerchantFeed(products: MerchantProduct[], baseUrl: string, now = new Date()): string {
  const items = products.flatMap((product) => {
    // Defense in depth: never expose seed or non-active products even if a caller
    // accidentally passes them. Keep active out-of-stock offers updated honestly.
    if (product.status !== "ACTIVE" || isDemoListing(product.slug) ||
        ["vehicles", "property"].includes(product.category.slug) ||
        !Number.isSafeInteger(product.priceCents) || product.priceCents <= 0) return [];
    const title = Array.from(clean(product.title)).slice(0, 150).join("");
    const description = Array.from(clean(product.description)).slice(0, 5000).join("");
    const images = [...new Set(product.images.map(({ url }) => imageUrl(url)).filter((url): url is string => url !== null))];
    if (!title || !description || !images[0]) return [];
    const link = new URL(productDetailPath(product.slug), baseUrl).href;
    const fields = [
      tag("id", product.id),
      tag("title", title),
      tag("description", description),
      tag("link", link),
      tag("image_link", images[0]),
      ...images.slice(1, 11).map((url) => tag("additional_image_link", url)),
      // Unknown supplier counts need a fresh confirmation; undated on-order
      // goods are not eligible for immediate-purchase advertising.
      tag(
        "availability",
        merchantAvailability({
          inventorySource: product.inventorySource,
          quantity: product.quantity,
          stockAvailability: product.stockAvailability,
          stockConfirmedAt: product.stockConfirmedAt,
          now,
        })
      ),
      tag("price", `${(product.priceCents / 100).toFixed(2)} KES`),
      tag("condition", product.condition === "NEW" ? "new" : "used"),
      tag("product_type", product.category.name),
      ...(product.brand && clean(product.brand) ? [tag("brand", product.brand)] : []),
      // No invented GTIN, MPN, shipping charges, or return terms.
    ];
    return [`<item>${fields.join("")}</item>`];
  });
  return '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0"><channel>' +
    '<title>MaliHub Kenya</title>' +
    `<link>${escapeXml(baseUrl)}</link><description>MaliHub Kenya product catalogue</description>` +
    items.join("\n") + '</channel></rss>';
}
