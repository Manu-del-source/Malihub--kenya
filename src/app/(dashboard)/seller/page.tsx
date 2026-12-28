import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import {
  Package,
  CheckCircle2,
  FileEdit,
  Tags,
  Eye,
  MessageCircle,
  Plus,
  ShoppingCart,
  TriangleAlert,
  Lock,
} from "lucide-react";
import { Container } from "@/components/ui/container";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/shared/empty-state";
import { requireSellerAccess } from "@/lib/auth";
import { BUYER_DASHBOARD_PATH, SELLER_DASHBOARD_PATH } from "@/lib/auth/config";
import { prisma } from "@/lib/prisma";
import { getSellerStats } from "@/services/listing-service";
import type { RecentInquiry } from "@/services/listing-service";
import { listSellerOrders } from "@/services/order-service";
import { formatKes, timeAgo } from "@/utils";
import { ORDER_STATUS_LABEL } from "@/lib/order-status";
import { SellerBusinessNameEditor } from "@/components/seller/seller-business-name-editor";

/**
 * Rendered per request — never prerendered: this route reads the session.
 *
 * Required because reading a Neon Auth session does not necessarily touch a
 * cookie (an unconfigured environment short-circuits first), so Next.js would
 * otherwise prerender this page as a static redirect to /login. The full
 * reasoning is in the layout banners and docs/auth/ARCHITECTURE.md §6.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Seller Centre" };

const STAT_CARDS = [
  { key: "totalListings" as const, label: "Total listings", icon: Package },
  { key: "activeListings" as const, label: "Active", icon: Tags },
  { key: "drafts" as const, label: "Drafts", icon: FileEdit },
  { key: "sold" as const, label: "Sold", icon: CheckCircle2 },
  { key: "totalViews" as const, label: "Total views", icon: Eye },
];

const VERIFICATION_STEPS = ["Business profile", "Under review", "Approved"] as const;

export default async function SellerDashboardPage() {
  // Seller access is decided by the `sellers` row, not by `role === "SELLER"`:
  // every role can still buy, and a SELLER-role account whose row was never
  // created must not be shown an empty seller dashboard. Administrators are
  // allowed through for support, so the row lookup below still guards the
  // seller-specific query.
  const { user } = await requireSellerAccess();

  const seller = await prisma.seller.findUnique({
    where: { userId: user.id },
    select: { id: true, businessName: true, verificationStatus: true },
  });
  if (!seller) redirect(BUYER_DASHBOARD_PATH);

  const [stats, recentOrders, lowStockCount] = await Promise.all([
    getSellerStats(user.id),
    // Real orders for this seller's listings, resolved from the session's
    // user id inside the service — never from a request parameter.
    listSellerOrders(prisma, user.id),
    prisma.product.count({
      where: { sellerId: seller.id, status: "ACTIVE", quantity: { lte: 3 } },
    }),
  ]);
  const ordersPreview = (recentOrders ?? []).slice(0, 5);
  const isVerified = seller.verificationStatus === "VERIFIED";
  const stepIndex = isVerified ? 2 : seller.verificationStatus === "PENDING" ? 1 : 0;

  return (
    <Container className="min-h-[calc(100svh-180px)] px-3 py-6 pb-28 text-foreground sm:px-6 sm:py-12">
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <div>
          <Badge variant={seller.verificationStatus === "VERIFIED" ? "verified" : "default"}>
            {seller.verificationStatus}
          </Badge>
          <SellerBusinessNameEditor initialName={seller.businessName} />
          <Link className="text-sm font-medium text-primary underline" href="/seller/earnings">Earnings and statements</Link>
        </div>
        {isVerified && (
          <Link
            href={`${SELLER_DASHBOARD_PATH}/listings/new`}
            className="inline-flex min-h-11 items-center gap-2 rounded-full bg-primary px-4 py-2 text-sm font-bold text-primary-foreground transition hover:bg-primary-400"
          >
            <Plus className="h-4 w-4" aria-hidden />
            Add new listing
          </Link>
        )}
      </div>

      {!isVerified && (
        <section className="mb-8 rounded-2xl border border-primary/25 bg-card p-5 sm:p-6" aria-label="Seller verification status">
          <h2 className="font-semibold text-foreground">
            {seller.verificationStatus === "PENDING"
              ? "Your seller application is under review"
              : seller.verificationStatus === "REJECTED"
                ? "Your seller application needs attention"
                : "Finish setting up your seller account"}
          </h2>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-muted-foreground">
            {seller.verificationStatus === "PENDING"
              ? "MaliHub is reviewing your business details. You can check or update your application while you wait."
              : seller.verificationStatus === "REJECTED"
                ? "Update your business details and resubmit your application. New listings are available after approval."
                : "Submit your business profile for review. Once MaliHub approves it, you can publish listings."}
          </p>

          <ol className="mt-5 grid grid-cols-3 gap-2" aria-label="Verification progress">
            {VERIFICATION_STEPS.map((step, i) => (
              <li key={step}>
                <div className={`h-1.5 rounded-full ${i <= stepIndex ? "bg-primary" : "bg-muted"}`} />
                <p className={`mt-2 text-xs ${i <= stepIndex ? "text-foreground" : "text-muted-foreground"}`}>{step}</p>
              </li>
            ))}
          </ol>

          <Link
            href="/seller/onboarding"
            className="mt-5 inline-flex items-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-bold text-primary-foreground transition hover:bg-primary-400"
          >
            {seller.verificationStatus === "PENDING" ? "View application" : "Complete application"}
          </Link>
        </section>
      )}

      {!isVerified ? (
        <div className="rounded-2xl border border-dashed border-border bg-card/50 p-6 text-center">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl border border-border bg-muted text-muted-foreground">
            <Lock className="h-5 w-5" aria-hidden />
          </div>
          <h2 className="mt-4 text-base font-semibold text-foreground">Unlocks after approval</h2>
          <p className="mx-auto mt-1 max-w-md text-sm leading-6 text-muted-foreground">
            Products, orders, sales and listing stats appear here once your seller account is approved.
          </p>
        </div>
      ) : (
        <>
          {stats.totalListings === 0 && (
            <div className="mb-8 rounded-2xl border border-dashed border-border bg-card py-16 text-center">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-border bg-muted text-primary">
                <Package className="h-6 w-6" aria-hidden />
              </div>
              <h2 className="mt-5 text-lg font-semibold text-foreground">You haven&apos;t listed any products yet.</h2>
              <p className="mx-auto mt-2 max-w-md px-5 text-sm leading-6 text-muted-foreground">
                Your first listing is how buyers find you. Add a product to start selling on MaliHub.
              </p>
              <Link
                href={`${SELLER_DASHBOARD_PATH}/listings/new`}
                className="mt-6 inline-flex items-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-bold text-primary-foreground transition hover:bg-primary-400"
              >
                <Plus className="h-4 w-4" aria-hidden />
                Add your first product
              </Link>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-4 lg:grid-cols-5">
            {STAT_CARDS.map(({ key, label, icon: Icon }) => (
              <div key={key} className="min-w-0 rounded-2xl border border-border bg-card p-3 sm:p-5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-primary/20 bg-primary/10 text-primary">
                  <Icon className="h-4 w-4" aria-hidden />
                </div>
                <p className="mt-3 font-mono text-xl font-medium tabular-nums [overflow-wrap:anywhere] sm:text-2xl">{stats[key].toLocaleString()}</p>
                <p className="text-xs text-muted-foreground">{label}</p>
              </div>
            ))}
          </div>
        </>
      )}

      {lowStockCount > 0 && (
        <div className="mt-4 flex items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
          <TriangleAlert className="h-4 w-4 shrink-0 text-amber-500" aria-hidden />
          <p className="text-amber-300">
            {lowStockCount} active listing{lowStockCount === 1 ? " is" : "s are"} low on
            stock (3 units or fewer).{" "}
            <Link
              href={`${SELLER_DASHBOARD_PATH}/listings`}
              className="underline hover:no-underline"
            >
              Update inventory →
            </Link>
          </p>
        </div>
      )}

      {/* ── Recent orders ───────────────────────────────────────────────── */}
      {isVerified && (<>
      <div className="mt-10">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-display text-xl font-medium">Recent orders</h2>
          <Link
            href={`${SELLER_DASHBOARD_PATH}/orders`}
            className="text-sm text-primary-400 hover:underline"
          >
            View all orders
          </Link>
        </div>

        {ordersPreview.length === 0 ? (
          <EmptyState
            icon={ShoppingCart}
            title="No orders yet."
            description="When buyers order your listings, the orders will appear here."
            actionLabel="Browse my listings"
            actionHref={`${SELLER_DASHBOARD_PATH}/listings`}
          />
        ) : (
          <div className="glass flex flex-col divide-y divide-border rounded-2xl">
            {ordersPreview.map((order) => (
              <div key={order.id} className="flex items-center justify-between gap-4 px-5 py-4">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">
                    <span className="font-mono">{order.orderNumber}</span>
                    <span className="ml-2 font-normal text-muted-foreground">
                      {order.buyer.profile?.fullName ?? "A buyer"}
                    </span>
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    {order.items
                      .map(
                        (item) =>
                          `${item.product.title}${item.quantity > 1 ? ` ×${item.quantity}` : ""}`
                      )
                      .join(", ")}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="font-mono text-sm font-medium tabular-nums">
                    {formatKes(order.totalCents)}
                  </p>
                  <div className="mt-1 flex items-center justify-end gap-2">
                    <Badge>{ORDER_STATUS_LABEL[order.status]}</Badge>
                    <span className="text-xs text-muted-foreground">
                      {timeAgo(order.createdAt)}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="mt-10">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-display text-xl font-medium">Recent inquiries</h2>
          <Link href={`${SELLER_DASHBOARD_PATH}/listings`} className="text-sm text-primary-400 hover:underline">
            View all listings
          </Link>
        </div>

        {stats.recentInquiries.length === 0 ? (
          <EmptyState
            icon={MessageCircle}
            title="No inquiries yet"
            description="When buyers message you about a listing, their conversations will show up here."
          />
        ) : (
          <div className="glass flex flex-col divide-y divide-border rounded-2xl">
            {stats.recentInquiries.map((inquiry: RecentInquiry) => (
              <div key={inquiry.id} className="flex items-center justify-between px-5 py-4">
                <div>
                  <p className="text-sm font-medium text-foreground">
                    {inquiry.buyer.profile?.fullName ?? "A buyer"}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    About: {inquiry.product?.title ?? "a listing"}
                  </p>
                </div>
                <p className="text-xs text-muted-foreground">
                  {inquiry.lastMessageAt ? timeAgo(inquiry.lastMessageAt) : "—"}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>
      </>)}
    </Container>
  );
}
