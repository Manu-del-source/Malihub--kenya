/**
 * Checkout summary — a pure projection of the server's cart into the shape the
 * checkout screen renders.
 *
 * ─── Why it exists ──────────────────────────────────────────────────────────
 * `checkoutCart` creates ONE ORDER PER SELLER (Order.sellerId is required), so
 * the checkout screen has to show both the whole cart and the seller split
 * before the buyer commits. That projection is the same computation the cart
 * page used to do inline; extracting it here keeps it pure, unit-testable, and
 * — importantly — driven by values that came from `getCart`, never from a
 * client. No price is recomputed from user input anywhere in this module.
 *
 * Unavailable lines are excluded from every total (they cannot be checked
 * out), but they are still returned so the screen can name them.
 */

export type CheckoutSummaryLine = {
  id: string;
  productId: string;
  title: string;
  slug: string;
  imageUrl: string;
  quantity: number;
  unitPriceCents: number;
  lineTotalCents: number;
  isAvailable: boolean;
  stockAvailable: number;
  /** Supplier-sourced line: show availability, never a fabricated count. */
  inventorySource?: "OWN_STOCK" | "SUPPLIER_STOCK";
  quantityUnknown?: boolean;
  availabilityLabel?: string | null;
  /** Unknown-count supplier line whose seller confirmation is missing or
   *  older than 48h — payment stays blocked until the seller confirms. */
  requiresStockConfirmation?: boolean;
  confirmationRequested?: boolean;
};

export type CheckoutSummaryGroup = {
  sellerId: string;
  sellerName: string;
  lines: CheckoutSummaryLine[];
  subtotalCents: number;
};

export type CheckoutSummary = {
  groups: CheckoutSummaryGroup[];
  /** Distinct sellers — i.e. how many orders checkout will create. */
  sellerCount: number;
  itemCount: number;
  unavailableCount: number;
  /** Available lines waiting on a seller availability confirmation. The pay
   *  button stays disabled while this is above zero — `POST /api/orders`
   *  rejects them with `confirmation_required` regardless. */
  confirmationRequiredCount: number;
  subtotalCents: number;
  /**
   * What the buyer will pay. Delivery is arranged with the seller at this
   * phase, so there is no delivery line and the total equals the subtotal —
   * the same rule `checkoutCart` applies when it writes `Order.totalCents`.
   */
  totalCents: number;
};

/** The subset of a server cart line this projection needs (structurally typed). */
export type CartLineLike = {
  id: string;
  productId: string;
  quantity: number;
  unitPriceCents: number;
  isAvailable: boolean;
  stockAvailable: number;
  inventorySource?: "OWN_STOCK" | "SUPPLIER_STOCK";
  quantityUnknown?: boolean;
  availabilityLabel?: string | null;
  requiresStockConfirmation?: boolean;
  confirmationRequested?: boolean;
  product: {
    title: string;
    slug: string;
    images: Array<{ url: string }>;
    seller: { id: string; businessName: string };
  };
};

export function buildCheckoutSummary(lines: readonly CartLineLike[]): CheckoutSummary {
  const groups = new Map<string, CheckoutSummaryGroup>();

  for (const line of lines) {
    const lineTotalCents = line.isAvailable ? line.unitPriceCents * line.quantity : 0;
    const group = groups.get(line.product.seller.id) ?? {
      sellerId: line.product.seller.id,
      sellerName: line.product.seller.businessName,
      lines: [],
      subtotalCents: 0,
    };

    group.lines.push({
      id: line.id,
      productId: line.productId,
      title: line.product.title,
      slug: line.product.slug,
      imageUrl: line.product.images[0]?.url ?? "",
      quantity: line.quantity,
      unitPriceCents: line.unitPriceCents,
      lineTotalCents,
      isAvailable: line.isAvailable,
      stockAvailable: line.stockAvailable,
      inventorySource: line.inventorySource,
      quantityUnknown: line.quantityUnknown,
      availabilityLabel: line.availabilityLabel,
      requiresStockConfirmation: line.requiresStockConfirmation,
      confirmationRequested: line.confirmationRequested,
    });
    group.subtotalCents += lineTotalCents;
    groups.set(line.product.seller.id, group);
  }

  const ordered = [...groups.values()];
  const subtotalCents = ordered.reduce((sum, group) => sum + group.subtotalCents, 0);

  return {
    groups: ordered,
    sellerCount: ordered.length,
    itemCount: lines.length,
    unavailableCount: lines.filter((line) => !line.isAvailable).length,
    confirmationRequiredCount: lines.filter(
      (line) => line.isAvailable && line.requiresStockConfirmation
    ).length,
    subtotalCents,
    totalCents: subtotalCents,
  };
}
