import type { Metadata } from "next";
import { hasCatalogFilters } from "@/lib/seo/catalog";
import { Container } from "@/components/ui/container";
import { MarketplaceBrowser } from "@/components/marketplace/marketplace-browser";

const marketplaceMetadata: Metadata = {
  title: "Shop online in Kenya",
  description: "Shop products from verified Kenyan sellers. Browse electronics, fashion, footwear, furniture and home essentials, compare prices and find products near you.",
  alternates: { canonical: "/marketplace" },
};

type MarketplacePageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ searchParams }: MarketplacePageProps): Promise<Metadata> {
  return {
    ...marketplaceMetadata,
    ...(hasCatalogFilters(await searchParams) ? { robots: { index: false, follow: true } } : {}),
  };
}

/**
 * The canonical marketplace route — product listing, search, category and
 * county filters, sort and pagination over ACTIVE listings, all served from
 * the database through `searchListings`. It shares its implementation with
 * `/search` (MarketplaceBrowser) so the two can never diverge.
 *
 * Public by design: browsing the catalogue needs no session (see
 * `PROTECTED_PREFIXES` in src/lib/auth/config.ts).
 */
export default async function MarketplacePage({ searchParams }: MarketplacePageProps) {
  const rawParams = await searchParams;

  return (
    <main className="min-h-svh bg-background text-foreground">
      <Container className="py-6 sm:py-10">
        <MarketplaceBrowser rawParams={rawParams} categoryLanding />
      </Container>
    </main>
  );
}
