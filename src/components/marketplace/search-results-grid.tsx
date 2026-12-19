"use client";

import { Comparison } from "./comparison";
import { useEffect, useRef, useState } from "react";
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
  const [selection, setSelection] = useState<string[]>([]);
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
  const selectedItems = items.filter(item => selection.includes(item.id));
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
      {!featuredCarousel && (
        <Comparison items={selectedItems} clear={() => setSelection([])} />
      )}
      <div className="grid min-w-0 grid-cols-[repeat(2,minmax(0,1fr))] gap-2 sm:grid-cols-3 sm:gap-3 xl:grid-cols-4 2xl:grid-cols-5">
        {items.map((listing, i) => (
          <div key={listing.id} className="flex min-w-0 flex-col">
            <ListingCard listing={listing} priority={i < 2} className="flex-1" />
            {!featuredCarousel && (
              <label className="flex min-h-11 cursor-pointer items-center gap-2 px-2 text-xs has-[:disabled]:cursor-default has-[:disabled]:opacity-50">
                <input
                  type="checkbox"
                  checked={selection.includes(listing.id)}
                  disabled={selectedItems.length >= 3 && !selection.includes(listing.id)}
                  aria-label={"Compare " + listing.title}
                  onChange={() => setSelection(previous => previous.includes(listing.id)
                    ? previous.filter(id => id !== listing.id)
                    : selectedItems.length < 3 ? [...selectedItems.map(item => item.id), listing.id] : previous)}
                />
                Compare
              </label>
            )}
          </div>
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
