import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Boxes, ExternalLink } from "lucide-react";
import { Container } from "@/components/ui/container";
import {
  SupplierStockManager,
  type SupplierStockRow,
} from "@/components/shell/seller/supplier-stock-manager";
import { requireSellerAccess } from "@/lib/auth";
import { BUYER_DASHBOARD_PATH, SELLER_DASHBOARD_PATH } from "@/lib/auth/config";
import { prisma } from "@/lib/prisma";
import { STOCK_CONFIRMATION_MAX_AGE_HOURS } from "@/lib/inventory/supplier-stock";

/**
 * `/seller/inventory` — supplier-based inventory management for one seller.
 *
 * Read-only projection: availability state, the48h reconfirmation flag,
 * pending buyer confirmation requests and estimated profit/margin. Every
 * mutation happens through the server actions in
 * `seller/listings/supplier-stock-actions.ts`, which re-resolve ownership
 * server-side. Private supplier contacts never leave the database — only the
 * purchase price (seller-visible by design) is selected here.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Supplier stock" };

export default async function SellerInventoryPage() {
  const { user } = await requireSellerAccess();
  const seller = await prisma.seller.findUnique({
    where: { userId: user.id },
    select: { id: true, businessName: true },
  });
  if (!seller) redirect(BUYER_DASHBOARD_PATH);

  const listings = await prisma.product.findMany({
    where: { sellerId: seller.id, status: { not: "REMOVED" } },
    select: {
      id: true,
      title: true,
      status: true,
      inventorySource: true,
      stockAvailability: true,
      stockConfirmedAt: true,
      quantity: true,
      priceCents: true,
      supplierDetail: { select: { purchasePriceCents: true } },
    },
    orderBy: { updatedAt: "desc" },
  });

  const pendingCounts = listings.length
    ? await prisma.stockConfirmationRequest.groupBy({
        by: ["productId"],
        where: { status: "PENDING", productId: { in: listings.map((row) => row.id) } },
        _count: { _all: true },
      })
    : [];
  const pendingByProduct = new Map(
    pendingCounts.map((row) => [row.productId, row._count._all])
  );

  const toRow = (row: (typeof listings)[number]): SupplierStockRow => ({
    id: row.id,
    title: row.title,
    status: row.status,
    inventorySource: row.inventorySource,
    stockAvailability: row.stockAvailability,
    stockConfirmedAt: row.stockConfirmedAt,
    quantity: row.quantity,
    priceCents: row.priceCents,
    purchasePriceCents: row.supplierDetail?.purchasePriceCents ?? null,
    pendingRequests: pendingByProduct.get(row.id) ?? 0,
  });

  const supplierRows = listings.filter((row) => row.inventorySource === "SUPPLIER_STOCK").map(toRow);
  const ownRows = listings.filter((row) => row.inventorySource === "OWN_STOCK").map(toRow);
  const reconfirmDue = supplierRows.filter(
    (row) =>
      !row.stockConfirmedAt ||
      Date.now() - new Date(row.stockConfirmedAt).getTime() >
        STOCK_CONFIRMATION_MAX_AGE_HOURS * 3_600_000
  ).length;

  return (
    <Container className="min-h-[calc(100svh-180px)] px-3 py-6 pb-28 text-foreground sm:px-6 sm:py-12">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3 sm:mb-8">
        <div>
          <h1 className="flex items-center gap-2 font-display text-2xl font-medium sm:text-3xl">
            <Boxes className="h-6 w-6 text-primary" aria-hidden />
            Supplier stock
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            Manage listings sourced from external suppliers — confirm availability (valid{" "}
            {STOCK_CONFIRMATION_MAX_AGE_HOURS}h), update purchase prices and watch estimated
            margins. Buyer-facing pages only ever show availability, never supplier details.
          </p>
        </div>
        <Link
          href={`${SELLER_DASHBOARD_PATH}/listings`}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-border px-4 text-sm text-foreground transition hover:bg-foreground/[0.03]"
        >
          All listings
          <ExternalLink className="h-3.5 w-3.5" aria-hidden />
        </Link>
      </div>

      {reconfirmDue > 0 && (
        <div className="mb-6 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-600 dark:text-amber-400">
          {reconfirmDue} supplier listing{reconfirmDue === 1 ? "" : "s"} need
          {reconfirmDue === 1 ? "s" : ""} stock reconfirmation after{" "}
          {STOCK_CONFIRMATION_MAX_AGE_HOURS} hours.
        </div>
      )}

      <section className="mb-8">
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
          Supplier-sourced listings ({supplierRows.length})
        </h2>
        {supplierRows.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-foreground/10 bg-card px-5 py-10 text-center text-sm text-muted-foreground">
            No supplier-stock listings yet. Convert one below, or set the inventory source to
            &ldquo;Supplier stock&rdquo; while creating a listing.
          </div>
        ) : (
          <div className="space-y-3">
            {supplierRows.map((row) => (
              <SupplierStockManager key={row.id} row={row} />
            ))}
          </div>
        )}
      </section>

      <section>
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
          Own-stock listings ({ownRows.length})
        </h2>
        {ownRows.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-foreground/10 bg-card px-5 py-10 text-center text-sm text-muted-foreground">
            Every active listing is supplier-sourced.
          </div>
        ) : (
          <div className="space-y-3">
            {ownRows.map((row) => (
              <SupplierStockManager key={row.id} row={row} />
            ))}
          </div>
        )}
      </section>
    </Container>
  );
}
