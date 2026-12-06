import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { BadgeCheck } from "lucide-react";
import { Container } from "@/components/ui/container";
import { ListingCard } from "@/components/marketplace/listing-card";
import { toListingCardData } from "@/lib/mappers";
import { getPublicStorefront } from "@/lib/catalog/seller-storefront";
import Link from "next/link";
import { cache } from "react";

const loadStorefront = cache(getPublicStorefront);
type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const store = await loadStorefront((await params).slug);
  if (!store) return { robots: { index: false, follow: false } };
  return {
    title: `${store.seller.businessName} | Seller storefront`,
    ...(store.listings.length ? {} : { robots: { index: false, follow: true } }),
    description: `Explore available products from ${store.seller.businessName} in ${store.seller.county}. Browse listings and shop on MaliHub Kenya.`,
    alternates: { canonical: `/sellers/${store.canonicalSlug}` },
  };
}

export default async function StorefrontPage({ params }: Props) {
  const { slug } = await params;
  const store = await loadStorefront(slug);
  if (!store) notFound();
  if (slug !== store.canonicalSlug) permanentRedirect(`/sellers/${store.canonicalSlug}`);
  const { seller, listings } = store;
  return (
    <main className="min-h-svh bg-background">
      <Container className="py-6 sm:py-10">
        <Link href="/marketplace" className="text-sm text-primary hover:underline">Back to marketplace</Link>
        <header className="my-5 rounded-2xl border border-border bg-card p-5 sm:p-7">
          <h1 className="flex flex-wrap items-center gap-2 break-words font-display text-2xl font-semibold sm:text-3xl">{seller.businessName}
            {seller.verificationStatus === "VERIFIED" && <BadgeCheck className="h-6 w-6 text-primary" aria-label="Verified seller" />}
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">{seller.county} · {seller.verificationStatus === "VERIFIED" ? "Verified seller" : "MaliHub managed shop"}</p>
        </header>
        <h2 className="mb-4 text-lg font-semibold">Available products</h2>
        {listings.length ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {listings.map(product => <ListingCard key={product.id} listing={toListingCardData(product)} />)}
          </div>
        ) : <p className="text-muted-foreground">No products available from this shop right now.</p>}
      </Container>
    </main>
  );
}
