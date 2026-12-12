import type { Metadata } from "next";
import { isDemoListing } from "@/lib/catalog/demo-listings";
import { structuredAvailability } from "@/lib/inventory/supplier-stock";
import { formatKes, productDetailPath } from "@/utils";

type ProductSeoData = {
  slug: string;
  title: string;
  description: string;
  status: string;
  priceCents: number;
  quantity: number;
  /** Optional: present on catalog rows since supplier-based inventory. Older
   *  callers (fixtures) may omit it — own-stock semantics then apply. */
  inventorySource?: string;
  stockAvailability?: string | null;
  stockConfirmedAt?: Date | string | null;
  condition: string;
  brand?: string | null;
  county: string;
  images: Array<{ url: string }>;
  category: { name: string; slug: string };
};

export function isIndexableProduct(product: ProductSeoData, publicListing: boolean): boolean {
  return publicListing && product.status === "ACTIVE" && !isDemoListing(product.slug)
    && !["vehicles", "property"].includes(product.category.slug);
}

function truncate(text: string, limit: number): string {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (normalized.length <= limit) return normalized;
  const shortened = normalized.slice(0, limit - 1).replace(/\s+\S*$/, "").trim();
  return (shortened || normalized.slice(0, limit - 1)) + "…";
}

export function productMetadata(product: ProductSeoData, publicListing: boolean): Metadata {
  // Do not expose drafts or owner-only metadata to search engines.
  if (!isIndexableProduct(product, publicListing)) {
    return { title: product.title, robots: { index: false, follow: false } };
  }
  const canonical = productDetailPath(product.slug);
  const title = truncate(product.title, 65);
  const description = truncate(
    `${product.title} · ${formatKes(product.priceCents)} · ${product.county}, Kenya. ${product.description}`,
    160,
  );
  return {
    title,
    description,
    alternates: { canonical },
    openGraph: { title, description, url: canonical, images: product.images.slice(0, 1).map(({ url }) => url) },
  };
}

export function productStructuredData(product: ProductSeoData, publicListing: boolean, baseUrl: string) {
  if (!isIndexableProduct(product, publicListing)) return null;
  const url = new URL(productDetailPath(product.slug), baseUrl).href;
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Product",
        "@id": `${url}#product`,
        name: product.title,
        description: product.description,
        image: product.images.map(({ url }) => url),
        category: product.category.name,
        ...(product.brand?.trim() ? { brand: { "@type": "Brand", name: product.brand } } : {}),
        offers: {
          "@type": "Offer",
          url,
          priceCurrency: "KES",
          price: (product.priceCents / 100).toFixed(2),
          availability: structuredAvailability({
            inventorySource: product.inventorySource ?? "OWN_STOCK",
            quantity: product.quantity,
            stockConfirmedAt: product.stockConfirmedAt,
            stockAvailability: (product.stockAvailability ?? null) as
              | import("@prisma/client").ListingAvailability
              | null,
          }),
          itemCondition: product.condition === "NEW" ? "https://schema.org/NewCondition" : "https://schema.org/UsedCondition",
        },
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Marketplace", item: new URL("/marketplace", baseUrl).href },
          { "@type": "ListItem", position: 2, name: product.category.name, item: new URL(`/categories/${encodeURIComponent(product.category.slug)}`, baseUrl).href },
          { "@type": "ListItem", position: 3, name: product.title, item: url },
        ],
      },
    ] as const,
  };
}

/** Escape HTML-sensitive characters in seller-provided text before embedding JSON-LD. */
export function serializeJsonLd(value: object): string {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}
