import { publicDeliveryRates } from "@/modules/orders/delivery-pricing";
import { sellerFeedback } from "@/services/seller-feedback";
import Link from "next/link";
import { MapPin, Package, ShieldCheck, ChevronDown } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { ListingGallery } from "@/components/marketplace/listing-gallery";
import { SellerInfoCard } from "@/components/marketplace/seller-info-card";
import { FavoriteButton } from "@/components/marketplace/favorite-button";
import { ShareButtons } from "@/components/marketplace/share-buttons";
import { ReportListingDialog } from "@/components/marketplace/report-listing-dialog";
import { SimilarListings } from "@/components/marketplace/similar-listings";
import { ViewTracker } from "@/components/marketplace/view-tracker";
import { ProductPurchaseActions } from "@/components/marketplace/product-purchase-actions";
import {
  availabilityLabel,
  isPurchasableAvailability,
  isQuantityUnknown,
  requiresStockConfirmation,
} from "@/lib/inventory/supplier-stock";
import { StartChatButton } from "@/components/marketplace/start-chat-button";
import { getSimilarListings } from "@/services/search-service";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { canViewListing } from "@/lib/listing-visibility";
import { productStructuredData, serializeJsonLd } from "@/lib/seo/product";
import type { UserRole } from "@prisma/client";
import { formatKes } from "@/utils";
import type { ProductWithRelations } from "@/types";

const CONDITION_LABEL: Record<string, string> = {
  NEW: "Brand New",
  LIKE_NEW: "Like New",
  GOOD: "Good",
  FAIR: "Fair",
};

export async function ProductDetail({
  product,
  canonicalPath,
}: {
  product: ProductWithRelations & { status: string; ownerId: string; ownerRole?: UserRole; stockConfirmedAt?: Date | null };
  canonicalPath: string;
}) {
  const user = (await getCurrentUser())?.user;
  const shareWhatsapp = product.contactPreference === "WHATSAPP" || product.contactPreference === "ANY";
  const [isFavorited, similar, sellerProfile, feedback] = await Promise.all([
    user
      ? prisma.wishlist
          .findUnique({ where: { userId_productId: { userId: user.id, productId: product.id } } })
          .then((w: unknown) => !!w)
      : Promise.resolve(false),
    getSimilarListings(product.id, product.category.id, product.county),
    shareWhatsapp
      ? prisma.profile.findUnique({ where: { userId: product.ownerId }, select: { whatsapp: true } })
      : Promise.resolve(null),
    sellerFeedback({ products: { some: { id: product.id } } }),
  ]);

  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "https://www.malihubke.online";
  const canonicalUrl = new URL(canonicalPath, appUrl).href;
  const structuredData = productStructuredData(product, canViewListing(product, null), appUrl);
  const isOwnListing = user?.id === product.ownerId;
  const isSold = product.status === "SOLD";
  // Supplier-sourced listings show a confirmed availability label instead of
  // a remaining count — an unknown count (quantity 0) must never render as
  // "0 available" or, worse, as a fabricated number.
  const supplierStock = product.inventorySource === "SUPPLIER_STOCK";
  const quantityUnknown = isQuantityUnknown(product);
  const confirmationPending = supplierStock && requiresStockConfirmation(product);
  const supplierAvailabilityLabel = supplierStock
    ? confirmationPending
      ? "Awaiting supplier confirmation"
      : product.stockAvailability === "AVAILABLE_ON_ORDER"
        ? "Available on order — shipping date not confirmed"
        : availabilityLabel(product.stockAvailability)
    : null;

  return (
    <>
      {structuredData && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(structuredData) }} />}
      <ViewTracker productId={product.id} />
      <main className="mx-auto w-full max-w-6xl px-3 pb-[calc(env(safe-area-inset-bottom)+8rem)] pt-3 sm:px-6 sm:pt-5 lg:pb-12">
      <nav aria-label="Breadcrumb" className="mb-3 flex flex-wrap items-center gap-2 text-xs text-muted-foreground sm:text-sm">
        <Link href="/marketplace" className="transition-colors hover:text-primary">Marketplace</Link>
        <span aria-hidden>/</span>
        <Link href={`/categories/${product.category.slug}`} className="transition-colors hover:text-primary">{product.category.name}</Link>
        <span aria-hidden>/</span>
        <span className="max-w-[min(55vw,24rem)] truncate font-medium text-foreground" aria-current="page">{product.title}</span>
      </nav>

      <div className="grid min-w-0 grid-cols-1 items-start gap-3 lg:grid-cols-[minmax(0,1.15fr)_minmax(320px,0.85fr)] lg:gap-6">
        <section className="min-w-0 overflow-hidden rounded-lg border border-border bg-card">
          <ListingGallery images={product.images.map(({ url }) => ({ url }))} title={product.title} />
        </section>

        <div className="min-w-0 space-y-3">
          <section className="rounded-lg border border-border bg-card p-3.5 sm:p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="mb-1 text-xs text-muted-foreground">{product.category.name}</p>
                <h1 className="break-words text-xl font-semibold leading-snug tracking-tight text-foreground [overflow-wrap:anywhere] sm:text-2xl lg:text-3xl">
                  {product.title}
                </h1>
              </div>
              <FavoriteButton productId={product.id} initialFavorited={isFavorited} className="shrink-0" />
            </div>
            <div className="mt-3 flex flex-wrap items-baseline gap-2">
              <p className="break-words text-3xl font-bold tracking-tight tabular-nums text-primary [overflow-wrap:anywhere] sm:text-4xl">{formatKes(product.priceCents)}</p>
              {product.isNegotiable && <span className="text-xs font-medium text-muted-foreground">Negotiable</span>}
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {isSold && <Badge variant="primary">Sold</Badge>}
              <Badge>{CONDITION_LABEL[product.condition] ?? product.condition}</Badge>
            </div>

            {product.priceTiers.length > 0 && (
              <div className="mt-3 rounded-xl border border-primary/20 bg-primary/5 p-3">
                <p className="text-xs font-semibold text-foreground">Better prices when you buy more</p>
                <ul className="mt-2 grid gap-1.5 text-xs text-muted-foreground sm:grid-cols-2">
                  <li className="flex justify-between gap-3"><span>1–{product.priceTiers[0]!.minQuantity - 1} units</span><span className="font-mono font-semibold text-foreground">{formatKes(product.priceCents)} each</span></li>
                  {product.priceTiers.map((tier, index) => (
                    <li key={tier.minQuantity} className="flex justify-between gap-3"><span>{tier.minQuantity}{product.priceTiers[index + 1] ? `–${product.priceTiers[index + 1]!.minQuantity - 1}` : "+"} units</span><span className="font-mono font-semibold text-foreground">{formatKes(tier.unitPriceCents)} each</span></li>
                  ))}
                </ul>
              </div>
            )}

            <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 border-y border-border py-3 text-xs text-muted-foreground sm:text-sm">
              <span className="inline-flex items-center gap-1.5"><MapPin className="h-4 w-4 text-primary" aria-hidden />Item location · {product.subCounty ? `${product.subCounty}, ` : ""}{product.county}</span>
              <span className="inline-flex items-center gap-1.5">
                <Package className="h-4 w-4 text-primary" aria-hidden />
                {isSold
                  ? "Sold out"
                  : supplierStock
                    ? (supplierAvailabilityLabel ?? "Availability confirmed before payment")
                    : `${product.quantity} available`}
              </span>
            </div>

            {!isSold && !isOwnListing && <DeliveryPreview />}

            <div className="mt-4">
              {!isOwnListing ? (
                <ProductPurchaseActions
                  productId={product.id}
                  status={product.status}
                  stock={product.quantity}
                  availability={
                    supplierStock
                      ? {
                          label: supplierAvailabilityLabel ?? "Availability confirmed before payment",
                          purchasable: isPurchasableAvailability(product.stockAvailability),
                          quantityUnknown,
                        }
                      : undefined
                  }
                  isLoggedIn={!!user}
                  redirectTo={canonicalPath}
                  basePriceCents={product.priceCents}
                  priceTiers={product.priceTiers}
                  chatAction={<StartChatButton sellerId={product.ownerId} productId={product.id} isLoggedIn={!!user} redirectTo={canonicalPath} />}
                />
              ) : (
                <p className="rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground">This is your listing.</p>
              )}
              {isSold && <p className="mt-2 text-xs text-muted-foreground">This item is marked as sold and cannot be purchased.</p>}
            </div>
          </section>

          <SellerInfoCard completed={feedback.completed} seller={{ ...product.seller, ratingAverage: feedback.average, ratingCount: feedback.count }} contactPreference={product.contactPreference} whatsapp={sellerProfile?.whatsapp} isOwnListing={isOwnListing} />

          <div className="rounded-lg border border-border bg-card px-4 py-3">
            <div className="flex items-center gap-2 text-sm font-semibold"><ShieldCheck className="h-4 w-4 text-primary" aria-hidden />Pay through MaliHub checkout</div>
            <p className="mt-1 text-sm leading-6 text-muted-foreground">
              Choose a payment method at checkout. MaliHub confirms payment with the provider and does not provide escrow.
            </p>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-2 text-sm font-medium text-primary underline underline-offset-4">
              <Link href="/returns">Returns and refunds</Link>
              <Link href="/support">Get help with an order</Link>
            </div>
          </div>
        </div>
      </div>

      <section className="mt-4 space-y-2">
        <details className="group rounded-lg border border-border bg-card px-4 py-3" open>
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-base font-semibold">
            About this product <ChevronDown className="h-4 w-4 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden />
          </summary>
          <p className="whitespace-pre-line pt-3 text-sm leading-6 text-muted-foreground">{product.description}</p>
        </details>
        <details className="group rounded-lg border border-border bg-card px-4 py-3">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-base font-semibold">
            Specifications <ChevronDown className="h-4 w-4 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden />
          </summary>
          <dl className="mt-3 divide-y divide-border text-sm">
            <div className="flex items-start justify-between gap-4 py-2"><dt className="text-muted-foreground">Category</dt><dd className="text-right font-medium text-foreground">{product.category.name}</dd></div>
            {product.brand && <div className="flex items-start justify-between gap-4 py-2"><dt className="text-muted-foreground">Brand</dt><dd className="text-right font-medium text-foreground">{product.brand}</dd></div>}
            {product.condition && <div className="flex items-start justify-between gap-4 py-2"><dt className="text-muted-foreground">Condition</dt><dd className="text-right font-medium text-foreground">{CONDITION_LABEL[product.condition] ?? product.condition}</dd></div>}
            {product.size && <div className="flex items-start justify-between gap-4 py-2"><dt className="text-muted-foreground">Size</dt><dd className="text-right font-medium text-foreground">{product.size}{product.sizeSystem ? ` (${product.sizeSystem === "CLOTHING" ? "Clothing" : product.sizeSystem})` : ""}</dd></div>}
            {product.availableSizes && <div className="flex items-start justify-between gap-4 py-2"><dt className="text-muted-foreground">Available sizes</dt><dd className="text-right font-medium text-foreground">{product.availableSizes}</dd></div>}
            {product.packSize && <div className="flex items-start justify-between gap-4 py-2"><dt className="text-muted-foreground">Pack size / unit</dt><dd className="text-right font-medium text-foreground">{product.packSize}</dd></div>}
            <div className="flex items-start justify-between gap-4 py-2"><dt className="text-muted-foreground">Item location</dt><dd className="text-right font-medium text-foreground">{product.subCounty ? `${product.subCounty}, ` : ""}{product.county}</dd></div>
          </dl>
        </details>
        <div className="flex flex-wrap items-center justify-between gap-3 px-1 py-2">
          <ShareButtons title={product.title} url={canonicalUrl} />
          <ReportListingDialog productId={product.id} />
        </div>
      </section>

      <SimilarListings listings={similar} />
      </main>
    </>
  );
}

function DeliveryPreview() {
  const rates = publicDeliveryRates();
  return (
    <div className="mt-3 text-sm leading-5">
      {rates === null ? (
        <p><strong>Delivery charged separately.</strong> Confirm the cost and arrival date with the seller before paying.</p>
      ) : rates.length === 0 ? (
        <p>Delivery rates unavailable. <Link href="/contact" className="underline">Contact support</Link> before ordering.</p>
      ) : (
        <details>
          <summary className="cursor-pointer py-2 font-semibold text-primary">Check delivery by county</summary>
          <p className="text-muted-foreground">Estimated fee per seller. Confirm the total at checkout and the arrival date with the seller.</p>
          <dl className="my-2 max-h-48 divide-y divide-border overflow-y-auto pr-2" tabIndex={0} aria-label="Delivery estimates">
            {rates.map(({ county, feeCents }) => (
              <div key={county} className="flex justify-between gap-3 py-2">
                <dt>{county}</dt>
                <dd className="font-medium tabular-nums">{formatKes(feeCents)}</dd>
              </div>
            ))}
          </dl>
          <p>County missing? <Link href="/contact" className="underline">Contact support</Link> before ordering.</p>
        </details>
      )}
    </div>
  );
}
