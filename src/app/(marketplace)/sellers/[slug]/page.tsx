import { sellerFeedback } from "@/services/seller-feedback";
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
  const feedback = await sellerFeedback({ id: seller.id });
  return (
    <main className="min-h-svh bg-background">
      <Container className="py-6 sm:py-10">
        <Link href="/marketplace" className="text-sm text-primary hover:underline">Back to marketplace</Link>
        <header className="my-5 rounded-2xl border border-border bg-card p-5 sm:p-7">
          <h1 className="flex flex-wrap items-center gap-2 break-words font-display text-2xl font-semibold sm:text-3xl">{seller.businessName}
            {seller.verificationStatus === "VERIFIED" && <BadgeCheck className="h-6 w-6 text-primary" aria-label="Verified seller" />}
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">{seller.county} · {seller.verificationStatus === "VERIFIED" ? "Verified seller" : "MaliHub managed shop"}</p>
          <p className="mt-2 text-sm">{feedback.completed} completed {feedback.completed === 1 ? "order" : "orders"} · {listings.length} active {listings.length === 1 ? "listing" : "listings"}{listings.length === 100 ? " shown" : ""}</p>
        </header>
        <section className="mb-6 rounded-2xl border border-border bg-card p-5">
          <h2 className="font-semibold">Verified buyer reviews</h2>
          {feedback.count ? (
            <>
              <p className="mt-1 text-sm">{feedback.average.toFixed(1)} / 5 ★ from {feedback.count} {feedback.count === 1 ? "review" : "reviews"}</p>
              <ul className="mt-3 divide-y divide-border">
                {feedback.recent.map((entry, i) => (
                  <li key={i} className="flex flex-wrap gap-3 py-2 text-sm">
                    <strong>{entry.rating} / 5 ★</strong>
                    {entry.comment && <span>{entry.comment}</span>}
                  </li>
                ))}
              </ul>
            </>
          ) : <p className="mt-1 text-sm">No verified reviews yet.</p>}
          <p className="mt-2 text-xs text-muted-foreground">Only buyers with a paid, delivered or completed MaliHub order can review this seller. Each order can be reviewed once.</p>
        </section>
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
