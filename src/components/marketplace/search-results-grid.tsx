"use client";

import { useEffect, useRef } from "react";
import { FeaturedProductCarousel } from "@/components/landing/featured-product-carousel";
import { Loader2, SearchX } from "lucide-react";
import { ListingCard, type ListingCardData } from "@/components/marketplace/listing-card";
import { ListingGridSkeleton } from "@/components/marketplace/listing-skeleton";
import { EmptyState } from "@/components/shared/empty-state";
import { useSearchListings } from "@/hooks/use-search-listings";

export function SearchResultsGrid({
  searchParamsString,
  initialItems,
  initialNextCursor,
  initialHasMore,
  emptyTitle = "No listings match your search",
  emptyDescription = "Try adjusting your filters or searching a broader term.",
  featuredCarousel = false,
}: {
  searchParamsString: string;
  initialItems: ListingCardData[];
  initialNextCursor: string | null;
  initialHasMore: boolean;
  emptyTitle?: string;
  emptyDescription?: string;
  featuredCarousel?: boolean;
}) {
  const sentinelRef = useRef<HTMLDivElement>(null);
  const { data, fetchNextPage, hasNextPage, isFetchingNextPage, isLoading } = useSearchListings(
    searchParamsString,
    { items: initialItems, nextCursor: initialNextCursor, hasMore: initialHasMore }
  );

  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && hasNextPage && !isFetchingNextPage) fetchNextPage();
      },
      { rootMargin: "500px 0px" }
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [fetchNextPage, hasNextPage, isFetchingNextPage]);

  const pages = data?.pages ?? [
    { items: initialItems, nextCursor: initialNextCursor, hasMore: initialHasMore },
  ];
  const items = pages.flatMap((p) => p.items);
  const hasMore = data ? (hasNextPage ?? false) : initialHasMore;

  if (isLoading && items.length === 0) return <ListingGridSkeleton />;

  if (items.length === 0) {
    return (
      <EmptyState
        icon={SearchX}
        title={emptyTitle}
        description={emptyDescription}
      />
    );
  }

  return (
    <div>
      {featuredCarousel && (
        <div className="mb-7 sm:mb-9">
          <FeaturedProductCarousel products={items.slice(0, 8)} />
        </div>
      )}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-display text-base font-semibold tracking-tight sm:text-lg">More products to explore</h3>
        <span className="text-xs text-muted-foreground">Browse the latest listings</span>
      </div>
      <div className="grid min-w-0 grid-cols-[repeat(2,minmax(0,1fr))] gap-2.5 sm:grid-cols-3 sm:gap-4 xl:grid-cols-4 2xl:grid-cols-5">
        {items.map((listing, i) => (
          <ListingCard key={listing.id} listing={listing} priority={i < 2} />
        ))}
      </div>
      {hasMore && (
        <div ref={sentinelRef} className="flex justify-center py-8 sm:py-10" aria-label="Loading more listings">
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-hidden />
        </div>
      )}
    </div>
  );
}
