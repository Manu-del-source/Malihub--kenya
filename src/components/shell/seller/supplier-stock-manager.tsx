"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { BadgeCheck, RefreshCw, TriangleAlert, PackagePlus, Wallet } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatKes } from "@/utils";
import {
  AVAILABILITY_LABELS,
  STOCK_CONFIRMATION_MAX_AGE_HOURS,
  estimateGrossMargin,
  isStockConfirmationFresh,
} from "@/lib/inventory/supplier-stock";
import {
  confirmSupplierStockAction,
  convertToSupplierStockAction,
  setListingAvailabilityAction,
  updateSupplierPurchasePriceAction,
} from "@/app/(dashboard)/seller/listings/supplier-stock-actions";
import type { ListingAvailability, ListingStatus } from "@prisma/client";

/**
 * Per-listing supplier-inventory controls shared by the seller inventory
 * screen and the admin inventory screen.
 *
 * Every action is a server action that re-resolves the caller's identity and
 * re-checks ownership/admin authorization server-side — this component is
 * presentation only. Availability changes never touch `products.quantity` of
 * an own-stock listing, and confirmations never edit the listing itself.
 */

export type SupplierStockRow = {
  id: string;
  title: string;
  status: ListingStatus;
  sellerName?: string;
  inventorySource: "OWN_STOCK" | "SUPPLIER_STOCK";
  stockAvailability: ListingAvailability | null;
  stockConfirmedAt: Date | string | null;
  quantity: number;
  priceCents: number;
  /** Private supplier purchase price (seller/admin only). */
  purchasePriceCents: number | null;
  /** Buyers waiting for an availability confirmation on this listing. */
  pendingRequests: number;
};

const AVAILABILITY_OPTIONS = Object.entries(AVAILABILITY_LABELS) as [
  ListingAvailability,
  string
][];

const selectClass =
  "h-10 w-full rounded-xl border border-border bg-background/60 px-3 text-sm text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring";

function availabilityTone(availability: ListingAvailability | null): string {
  switch (availability) {
    case "IN_STOCK":
      return "border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400";
    case "LIMITED_STOCK":
      return "border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-400";
    case "AVAILABLE_ON_ORDER":
      return "border-sky-500/40 bg-sky-500/10 text-sky-600 dark:text-sky-400";
    default:
      return "border-destructive/40 bg-destructive/10 text-destructive";
  }
}

function run(
  startTransition: (fn: () => Promise<void>) => void,
  fn: () => Promise<{ success: boolean; error?: string }>,
  successMessage: string
) {
  startTransition(async () => {
    const result = await fn();
    if (!result.success) {
      toast.error(result.error ?? "Something went wrong. Please try again.");
      return;
    }
    toast.success(successMessage);
  });
}

export function SupplierStockManager({
  row,
  mode = "seller",
}: {
  row: SupplierStockRow;
  mode?: "seller" | "admin";
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [restockAvailability, setRestockAvailability] =
    useState<ListingAvailability>("IN_STOCK");
  const [convertAvailability, setConvertAvailability] =
    useState<ListingAvailability>("IN_STOCK");
  const [convertQuantity, setConvertQuantity] = useState("");
  const [purchasePrice, setPurchasePrice] = useState(
    row.purchasePriceCents != null ? String(Math.round(row.purchasePriceCents / 100)) : ""
  );

  const isSupplier = row.inventorySource === "SUPPLIER_STOCK";
  const quantityUnknown = isSupplier && row.quantity <= 0;
  const confirmationFresh = isStockConfirmationFresh(row.stockConfirmedAt);
  const needsReconfirmation = isSupplier && !confirmationFresh;
  const margin = estimateGrossMargin(row.priceCents, row.purchasePriceCents);
  const actionable = row.status !== "REMOVED" && row.status !== "SOLD";

  const refresh = () => router.refresh();

  function confirmAvailability() {
    run(
      startTransition,
      () => confirmSupplierStockAction(row.id),
      `Availability confirmed for ${STOCK_CONFIRMATION_MAX_AGE_HOURS} hours.`
    );
    // refresh happens inside the action's revalidation; nudge the client too.
    setTimeout(refresh, 300);
  }

  function applyAvailability() {
    run(
      startTransition,
      () => setListingAvailabilityAction(row.id, restockAvailability),
      `Marked ${AVAILABILITY_LABELS[restockAvailability].toLowerCase()}.`
    );
    setTimeout(refresh, 300);
  }

  function markOutOfStock() {
    run(
      startTransition,
      () => setListingAvailabilityAction(row.id, "OUT_OF_STOCK"),
      "Marked out of stock."
    );
    setTimeout(refresh, 300);
  }

  function convert() {
    const known = convertQuantity.trim() === "" ? null : Number(convertQuantity);
    if (known != null && (!Number.isInteger(known) || known < 1 || known > 9999)) {
      toast.error("Exact quantity must be a whole number between 1 and 9999, or left blank.");
      return;
    }
    run(
      startTransition,
      () => convertToSupplierStockAction(row.id, convertAvailability, known),
      "Listing converted to supplier stock. Confirm availability to enable checkout."
    );
    setTimeout(refresh, 300);
  }

  function savePurchasePrice() {
    const raw = purchasePrice.trim();
    if (raw === "") {
      run(
        startTransition,
        () => updateSupplierPurchasePriceAction(row.id, null),
        "Supplier purchase price cleared."
      );
      setTimeout(refresh, 300);
      return;
    }
    const cents = Math.round(Number(raw) * 100);
    if (!Number.isFinite(cents) || cents <= 0 || cents > 999_999_999) {
      toast.error("Enter a valid purchase price in KSh.");
      return;
    }
    run(
      startTransition,
      () => updateSupplierPurchasePriceAction(row.id, cents),
      "Supplier purchase price updated."
    );
    setTimeout(refresh, 300);
  }

  return (
    <div className="rounded-xl border border-border bg-background/40 p-3 sm:p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-foreground">
            {mode === "admin" && row.sellerName && (
              <span className="mr-1.5 text-xs font-normal text-muted-foreground">
                {row.sellerName} ·
              </span>
            )}
            {row.title}
          </p>
          <p className="mt-0.5 font-mono text-xs tabular-nums text-muted-foreground">
            {formatKes(row.priceCents)}
            {margin ? (
              <span className="ml-2 text-emerald-600 dark:text-emerald-400">
                est. profit {formatKes(margin.grossProfitCents)} ·{" "}
                {(margin.marginBps / 100).toFixed(1)}%
              </span>
            ) : isSupplier ? (
              <span className="ml-2">add purchase price to see margin</span>
            ) : null}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {isSupplier ? (
            <span
              className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${availabilityTone(
                row.stockAvailability
              )}`}
            >
              {row.stockAvailability
                ? AVAILABILITY_LABELS[row.stockAvailability]
                : "No availability set"}
            </span>
          ) : (
            <span className="rounded-full border border-border px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
              Own stock · {row.quantity} left
            </span>
          )}
          {needsReconfirmation && (
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-600 dark:text-amber-400">
              <TriangleAlert className="h-3 w-3" aria-hidden />
              Reconfirm stock {STOCK_CONFIRMATION_MAX_AGE_HOURS}h+
            </span>
          )}
          {row.pendingRequests > 0 && (
            <span className="rounded-full border border-primary/40 bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
              {row.pendingRequests} buyer request{row.pendingRequests === 1 ? "" : "s"}
            </span>
          )}
        </div>
      </div>

      {actionable && (
        <details className="group mt-3 border-t border-border pt-3">
          <summary className="cursor-pointer list-none text-xs font-semibold text-primary">
            Manage inventory
            <span className="ml-1 text-muted-foreground group-open:hidden">▸</span>
            <span className="ml-1 hidden text-muted-foreground group-open:inline">▾</span>
          </summary>

          <div className="mt-3 space-y-4">
            {isSupplier ? (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={isPending || confirmationFresh}
                    onClick={confirmAvailability}
                  >
                    <BadgeCheck className="h-3.5 w-3.5" aria-hidden />
                    {confirmationFresh
                      ? `Confirmed · valid ${STOCK_CONFIRMATION_MAX_AGE_HOURS}h`
                      : "Confirm availability"}
                  </Button>
                  {row.stockAvailability === "OUT_OF_STOCK" ? (
                    <div className="flex items-center gap-2">
                      <select
                        aria-label="Restock availability"
                        className={`${selectClass} h-10 w-auto min-w-[9.5rem]`}
                        value={restockAvailability}
                        onChange={(event) =>
                          setRestockAvailability(event.target.value as ListingAvailability)
                        }
                      >
                        {AVAILABILITY_OPTIONS.filter(
                          ([value]) => value !== "OUT_OF_STOCK"
                        ).map(([value, label]) => (
                          <option key={value} value={value}>
                            {label}
                          </option>
                        ))}
                      </select>
                      <Button type="button" size="sm" disabled={isPending} onClick={applyAvailability}>
                        <RefreshCw className="h-3.5 w-3.5" aria-hidden />
                        Mark restocked
                      </Button>
                    </div>
                  ) : (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={isPending}
                      onClick={markOutOfStock}
                    >
                      Mark out of stock
                    </Button>
                  )}
                </div>

                <div className="flex flex-wrap items-end gap-2">
                  <label className="block">
                    <span className="text-xs text-muted-foreground">
                      Supplier purchase price (KSh)
                    </span>
                    <Input
                      type="number"
                      min={0}
                      value={purchasePrice}
                      onChange={(event) => setPurchasePrice(event.target.value)}
                      placeholder="e.g. 4200"
                      className="mt-1 h-10 w-36"
                    />
                  </label>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={isPending}
                    onClick={savePurchasePrice}
                  >
                    <Wallet className="h-3.5 w-3.5" aria-hidden />
                    Save price
                  </Button>
                  {quantityUnknown && (
                    <span className="pb-2 text-xs text-muted-foreground">
                      Exact count unknown — buyers see availability only.
                    </span>
                  )}
                </div>
              </>
            ) : (
              <div className="space-y-2">
                <p className="text-xs leading-5 text-muted-foreground">
                  Sourcing this from an external supplier? Convert it: the exact count becomes
                  unknown (unless you provide one) and buyers will need your availability
                  confirmation before payment.
                </p>
                <div className="flex flex-wrap items-end gap-2">
                  <label className="block">
                    <span className="text-xs text-muted-foreground">Availability</span>
                    <select
                      aria-label="Availability after conversion"
                      className={`${selectClass} mt-1 h-10 w-auto min-w-[9.5rem]`}
                      value={convertAvailability}
                      onChange={(event) =>
                        setConvertAvailability(event.target.value as ListingAvailability)
                      }
                    >
                      {AVAILABILITY_OPTIONS.map(([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block">
                    <span className="text-xs text-muted-foreground">
                      Exact quantity (optional)
                    </span>
                    <Input
                      type="number"
                      min={1}
                      max={9999}
                      value={convertQuantity}
                      onChange={(event) => setConvertQuantity(event.target.value)}
                      placeholder="Blank = unknown"
                      className="mt-1 h-10 w-36"
                    />
                  </label>
                  <Button type="button" size="sm" disabled={isPending} onClick={convert}>
                    <PackagePlus className="h-3.5 w-3.5" aria-hidden />
                    Convert to supplier stock
                  </Button>
                </div>
              </div>
            )}
          </div>
        </details>
      )}
    </div>
  );
}
