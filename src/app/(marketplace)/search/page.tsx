import type { Metadata } from "next";
import { Container } from "@/components/ui/container";
import { MarketplaceBrowser } from "@/components/marketplace/marketplace-browser";

export const metadata: Metadata = {
  title: "Search products",
  description: "Find products from verified sellers across Kenya. Compare prices, browse categories and filter local listings on MaliHub Kenya.",
  alternates: { canonical: "/marketplace" },
  robots: { index: false, follow: true },
};

type SearchPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/**
 * Legacy-compatible search route. Reads `searchParams`, which makes it
 * dynamic per request — same behaviour as always — and delegates to the
 * shared MarketplaceBrowser so `/search` and `/marketplace` can never drift
 * apart. New links should target `/marketplace`.
 */
export default async function SearchPage({ searchParams }: SearchPageProps) {
  const rawParams = await searchParams;

  return (
    <main className="min-h-svh bg-background">
      <Container className="py-10">
        <MarketplaceBrowser rawParams={rawParams} />
      </Container>
    </main>
  );
}
