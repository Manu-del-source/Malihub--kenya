import type { Metadata } from "next";
import Link from "next/link";
import { Boxes, Search } from "lucide-react";
import { Container } from "@/components/ui/container";
import { Input } from "@/components/ui/input";
import {
  SupplierStockManager,
  type SupplierStockRow,
} from "@/components/shell/seller/supplier-stock-manager";
import { requireAdministrator } from "@/lib/auth";
import { ADMIN_DASHBOARD_PATH } from "@/lib/auth/config";
import { prisma } from "@/lib/prisma";
import { STOCK_CONFIRMATION_MAX_AGE_HOURS } from "@/lib/inventory/supplier-stock";

/**
 * `/admin/inventory` — platform-wide supplier-stock management.
 *
 * Administrators may confirm availability, restate stock, update purchase
 * prices and convert ANY listing to supplier stock (support workflows); the
 * server actions still require an administrator role when the caller is not
 * the listing owner. Searches are server-side over validated input, and the
 * response contains only the fields `SupplierStockRow` binds — supplier
 * contacts stay out of every select.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Inventory — admin" };

const SUPPLIER_LIMIT = 200;
const OWN_LIMIT = 20;

export default async function AdminInventoryPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  await requireAdministrator();
  const query = ((await searchParams).q ?? "").trim().slice(0, 80);

  const rowSelect = {
    id: true,
    title: true,
    status: true,
    inventorySource: true,
    stockAvailability: true,
    stockConfirmedAt: true,
    quantity: true,
    priceCents: true,
    supplierDetail: { select: { purchasePriceCents: true } },
    seller: { select: { businessName: true } },
  } as const;

  const [supplierListings, ownListings] = await Promise.all([
    prisma.product.findMany({
      where: { inventorySource: "SUPPLIER_STOCK", status: { not: "REMOVED" } },
      select: rowSelect,
      orderBy: { updatedAt: "desc" },
      take: SUPPLIER_LIMIT,
    }),
    prisma.product.findMany({
      where: {
        inventorySource: "OWN_STOCK",
        status: { in: ["ACTIVE", "DRAFT"] },
        ...(query ? { title: { contains: query, mode: "insensitive" as const } } : {}),
      },
      select: rowSelect,
      orderBy: { updatedAt: "desc" },
      take: OWN_LIMIT,
    }),
  ]);

  const allIds = [...supplierListings, ...ownListings].map((row) => row.id);
  const pendingCounts = allIds.length
    ? await prisma.stockConfirmationRequest.groupBy({
        by: ["productId"],
        where: { status: "PENDING", productId: { in: allIds } },
        _count: { _all: true },
      })
    : [];
  const pendingByProduct = new Map(
    pendingCounts.map((row) => [row.productId, row._count._all])
  );

  const toRow = (row: (typeof supplierListings)[number]): SupplierStockRow => ({
    id: row.id,
    title: row.title,
    status: row.status,
    sellerName: row.seller.businessName,
    inventorySource: row.inventorySource,
    stockAvailability: row.stockAvailability,
    stockConfirmedAt: row.stockConfirmedAt,
    quantity: row.quantity,
    priceCents: row.priceCents,
    purchasePriceCents: row.supplierDetail?.purchasePriceCents ?? null,
    pendingRequests: pendingByProduct.get(row.id) ?? 0,
  });

  const supplierRows = supplierListings.map(toRow);
  const ownRows = ownListings.map(toRow);
  const reconfirmDue = supplierRows.filter(
    (row) =>
      !row.stockConfirmedAt ||
      Date.now() - new Date(row.stockConfirmedAt).getTime() >
        STOCK_CONFIRMATION_MAX_AGE_HOURS * 3_600_000
  ).length;

  return (
    <Container className="min-h-[calc(100svh-180px)] px-3 py-6 text-foreground sm:px-6 sm:py-12">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 font-display text-2xl font-medium sm:text-3xl">
            <Boxes className="h-6 w-6 text-primary" aria-hidden />
            Inventory
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            Supplier-based listings across all sellers: confirm availability (valid{" "}
            {STOCK_CONFIRMATION_MAX_AGE_HOURS}h), restate stock, update purchase prices and
            convert own-stock listings. Supplier contacts are never loaded here.
          </p>
        </div>
        <Link
          href={`${ADMIN_DASHBOARD_PATH}/listings`}
          className="inline-flex min-h-10 items-center rounded-full border border-border px-4 text-sm text-foreground transition hover:bg-foreground/[0.03]"
        >
          All listings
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
          Supplier-sourced listings ({supplierRows.length}
          {supplierListings.length === SUPPLIER_LIMIT ? "+" : ""})
        </h2>
        {supplierRows.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-foreground/10 bg-card px-5 py-10 text-center text-sm text-muted-foreground">
            No supplier-stock listings on the platform yet.
          </div>
        ) : (
          <div className="space-y-3">
            {supplierRows.map((row) => (
              <SupplierStockManager key={row.id} row={row} mode="admin" />
            ))}
          </div>
        )}
      </section>

      <section>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
            Convert own-stock listings ({ownRows.length}
            {ownListings.length === OWN_LIMIT ? "+" : ""})
          </h2>
          <form className="flex items-center gap-2" action="/admin/inventory" method="get">
            <label className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
                aria-hidden
              />
              <Input
                type="search"
                name="q"
                defaultValue={query}
                placeholder="Search title…"
                className="h-10 w-56 pl-8 text-sm"
              />
            </label>
            <button
              type="submit"
              className="h-10 rounded-xl border border-border px-4 text-sm text-foreground transition hover:bg-foreground/[0.03]"
            >
              Search
            </button>
          </form>
        </div>
        {ownRows.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-foreground/10 bg-card px-5 py-10 text-center text-sm text-muted-foreground">
            {query ? `No listings match “${query}”.` : "No active or draft own-stock listings."}
          </div>
        ) : (
          <div className="space-y-3">
            {ownRows.map((row) => (
              <SupplierStockManager key={row.id} row={row} mode="admin" />
            ))}
          </div>
        )}
      </section>
    </Container>
  );
}
