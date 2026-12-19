"use client";

import Link from "next/link";
import { BadgeCheck, Star } from "lucide-react";
import { WhatsAppIcon } from "@/components/icons/whatsapp-icon";
import { Button } from "@/components/ui/button";
import type { SellerVerificationStatus } from "@/types";

export function SellerInfoCard({
  seller,
  completed,
  contactPreference,
  whatsapp,
  isOwnListing,
}: {
  completed?: number;
  seller: {
    businessName: string;
    slug: string;
    logoUrl: string | null;
    verificationStatus: SellerVerificationStatus;
    ratingAverage: unknown;
    ratingCount?: number;
    county: string;
  };
  contactPreference: "CALL" | "WHATSAPP" | "CHAT" | "ANY";
  whatsapp?: string | null;
  isOwnListing?: boolean;
}) {
  const rating = Number(seller.ratingAverage as never) || 0;
  const showWhatsapp = (contactPreference === "WHATSAPP" || contactPreference === "ANY") && whatsapp;

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border bg-card p-3.5 sm:p-4">
      <Link href={`/sellers/${seller.slug}`} className="flex items-center gap-3">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-primary-400 to-secondary text-sm font-medium text-primary-foreground">
          {seller.businessName[0]?.toUpperCase()}
        </div>
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-1.5 break-words text-sm font-semibold text-foreground">
            {seller.businessName}
            {seller.verificationStatus === "VERIFIED" && (
              <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-1 text-xs font-medium text-primary">
                <BadgeCheck className="h-4 w-4" aria-hidden /> Verified seller
              </span>
            )}
          </p>
          <p className="text-xs text-muted-foreground">Seller profile{seller.county ? " · Based in " + seller.county : ""}</p>
        </div>
      </Link>

      {seller.verificationStatus === "VERIFIED" && (
        <p className="text-xs leading-5 text-muted-foreground">
          MaliHub checked this seller. The badge does not guarantee product quality or delivery.{" "}
          <Link href="/about" className="underline">Learn more</Link>
        </p>
      )}

      {completed !== undefined && <p className="text-sm">{completed} completed {completed === 1 ? "order" : "orders"}</p>}
      {rating > 0 ? (
        <div className="flex items-center gap-1.5 text-sm">
          <Star className="h-4 w-4 fill-primary text-primary" aria-hidden />
          <span className="font-medium text-foreground">{rating.toFixed(1)}</span>
          <span className="text-xs text-muted-foreground">({seller.ratingCount ?? 0} verified {seller.ratingCount === 1 ? "review" : "reviews"})</span>
        </div>
      ) : <p className="text-xs text-muted-foreground">No verified seller reviews yet</p>}

      {!isOwnListing && showWhatsapp && (
        <div className="flex flex-col gap-2">
          <Button variant="outline" size="lg" className="w-full" asChild>
            <a
              href={`https://wa.me/${whatsapp!.replace(/\D/g, "")}`}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Contact seller on WhatsApp"
            >
              <WhatsAppIcon className="mr-2 h-4 w-4" aria-hidden />
              WhatsApp seller
            </a>
          </Button>
        </div>
      )}
    </div>
  );
}
