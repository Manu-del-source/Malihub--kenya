"use client";

import Image from "next/image";
import Link from "next/link";
import { BadgeCheck, MapPin } from "lucide-react";
import { FavoriteButton } from "@/components/marketplace/favorite-button";
import { formatKes, cn, productDetailPath } from "@/utils";

export type ListingCardData = {
  id: string;
  slug: string;
  title: string;
  priceCents: number;
  isNegotiable: boolean;
  imageUrl: string;
  county: string;
  isVerifiedSeller: boolean;
  sellerName: string;
  favoriteCount: number;
  condition: "NEW" | "LIKE_NEW" | "GOOD" | "FAIR";
  isFavorited?: boolean;
};

const CONDITION_LABEL: Record<ListingCardData["condition"], string> = {
  NEW: "Brand New",
  LIKE_NEW: "Like New",
  GOOD: "Good",
  FAIR: "Fair",
};

export function ListingCard({
  listing,
  className,
  priority = false,
}: {
  listing: ListingCardData;
  className?: string;
  priority?: boolean;
}) {
  const href = productDetailPath(listing.slug);
  return (
    <article
      className={cn(
        "group relative min-w-0 overflow-hidden rounded-lg border border-border bg-card transition-colors hover:border-primary/50",
        className
      )}
    >
      <Link href={href} className="block h-full rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
        <div className="relative aspect-square overflow-hidden bg-white">
          {listing.imageUrl ? (
            <Image
              src={listing.imageUrl}
              alt={listing.title}
              fill
              sizes="(min-width: 1536px) 240px, (min-width: 1280px) 25vw, (min-width: 640px) 33vw, 48vw"
              priority={priority}
              className="object-contain p-1 transition-transform duration-300 motion-safe:group-hover:scale-[1.02] sm:p-2"
            />
          ) : (
            <span className="flex h-full items-center justify-center bg-muted px-2 text-center text-xs text-muted-foreground">No image available</span>
          )}
        </div>
        <div className="flex min-w-0 flex-col gap-1.5 p-2.5 sm:p-3">
          <h3 className="line-clamp-2 min-h-[2.5rem] break-words text-[13px] font-medium leading-5 text-foreground [overflow-wrap:anywhere] sm:text-sm">
            {listing.title}
          </h3>
          <p className="break-words text-base font-bold leading-tight tracking-tight tabular-nums text-primary [overflow-wrap:anywhere] sm:text-lg">
            {formatKes(listing.priceCents)}
          </p>
          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-muted-foreground">
            <span>{CONDITION_LABEL[listing.condition]}</span>
            {listing.isNegotiable && <span>· Negotiable</span>}
          </div>
          <div className="flex min-w-0 items-center gap-1 text-[11px] text-muted-foreground sm:text-xs">
            <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden />
            <span className="truncate">{listing.county}</span>
          </div>
          <div className="flex min-w-0 items-center gap-1 border-t border-border pt-1.5 text-[11px] text-muted-foreground sm:text-xs">
            <span className="min-w-0 truncate">{listing.sellerName}</span>
            {listing.isVerifiedSeller && (
              <span className="inline-flex shrink-0 items-center gap-0.5 text-primary" title="This seller has been verified by MaliHub" aria-label="Verified seller">
                <BadgeCheck className="h-3.5 w-3.5" aria-hidden />
              </span>
            )}
          </div>
        </div>
      </Link>
      <FavoriteButton
        productId={listing.id}
        initialFavorited={listing.isFavorited ?? false}
        className="absolute right-1.5 top-1.5 h-10 w-10 border border-black/10 !bg-white text-slate-700 shadow-sm hover:text-destructive aria-pressed:text-destructive sm:right-2 sm:top-2"
      />
    </article>
  );
}
