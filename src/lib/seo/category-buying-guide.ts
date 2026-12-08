import { isDemoListing } from "@/lib/catalog/demo-listings";

type GuideListing = {
  id: string;
  title: string;
  slug: string;
  priceCents: number;
  quantity: number;
  status: string;
};

/** Only compare real, published, available products on the current category page.
 * Keep the result bounded and do not infer specifications or price promises.
 */
export function comparisonListings<T extends GuideListing>(
  category: string,
  listings: readonly T[],
): T[] {
  const term = category === "home-appliances" ? /\bfreezers?\b/i
    : category === "electronics" ? /\bdrills?\b/i : null;
  if (!term) return [];
  return listings
    .filter((item) => item.status === "ACTIVE" && item.quantity > 0
      && !isDemoListing(item.slug) && term.test(item.title))
    .sort((a, b) => a.priceCents - b.priceCents || a.id.localeCompare(b.id))
    .slice(0, 6);
}
