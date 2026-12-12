import type { ListingAvailability } from "@prisma/client";
import { isDemoListing } from "@/lib/catalog/demo-listings";
import { isPurchasableAvailability } from "@/lib/inventory/supplier-stock";

type GuideListing = {
  id: string;
  title: string;
  slug: string;
  priceCents: number;
  quantity: number;
  status: string;
  inventorySource?: string;
  stockAvailability?: ListingAvailability | null;
};

type Guide = {
  id: string;
  title: string;
  introduction: string;
  checks: string[];
  term: RegExp;
};

const guides: Record<string, readonly Guide[]> = {
  "home-appliances": [
    {
      id: "microwave",
      title: "Compare microwave prices in Kenya",
      introduction: "Compare microwave ovens by capacity, cooking functions and listed price. Solo models suit reheating, while grill and convection functions can help with other cooking tasks.",
      checks: [
        "Capacity in litres, external dimensions and power requirements.",
        "Whether the model supports reheating, grilling or convection cooking; check the listing for its actual functions.",
        "Included accessories, warranty terms and the seller’s delivery arrangements.",
      ],
      term: /\bmicrowaves?\b/i,
    },
    {
      id: "freezer",
      title: "Compare freezer prices in Kenya",
      introduction: "Compare deep chest freezers by model and listed price. A smaller freezer may suit a home with limited space, while a larger capacity can be useful for bulk food storage or a business.",
      checks: [
        "Capacity in litres, external dimensions and space for the lid to open.",
        "Energy consumption, temperature controls and the defrost method described for the model.",
        "Warranty terms, included accessories and the seller’s delivery arrangements.",
      ],
      term: /\bfreezers?\b/i,
    },
  ],
  electronics: [
    {
      id: "tcl-tv",
      title: "Compare TCL TV prices in Kenya",
      introduction: "Compare listed TCL smart televisions by screen size, resolution and price. Check whether a model is in stock or available on order before buying.",
      checks: [
        "Screen size in inches, picture resolution and the exact model number.",
        "Smart TV platform, supported streaming apps, ports and connectivity.",
        "Listed availability, warranty terms and the seller’s delivery arrangements.",
      ],
      // The catalogue includes a listing titled “TCL 32″ Smart” without “TV”.
      term: /\btcl\b.*(?:\b(?:tv|television)\b|\b\d{2}\s*(?:inch(?:es)?|["″])\s*smart\b)/i,
    },
    {
      id: "drill",
      title: "Compare drill machine prices in Kenya",
      introduction: "Compare cordless drills and drill kits by model and listed price. Consider the materials you plan to drill, how often you will use the tool, and the accessories included with each kit.",
      checks: [
        "Battery capacity, charging time and whether batteries and a charger are included.",
        "Chuck size, drill bits, speed settings and suitability for the intended material.",
        "Warranty terms, replacement batteries and the seller’s delivery arrangements.",
      ],
      term: /\bdrills?\b/i,
    },
  ],
};

function listingAvailability(item: GuideListing) {
  if (item.inventorySource === "SUPPLIER_STOCK") {
    if (!isPurchasableAvailability(item.stockAvailability)) return "out_of_stock";
    return item.stockAvailability === "AVAILABLE_ON_ORDER" ? "on_order" : "in_stock";
  }
  return item.quantity > 0 ? "in_stock" : "out_of_stock";
}

export function comparisonAvailability(item: GuideListing): string {
  const availability = listingAvailability(item);
  if (availability === "on_order") return "Available on order";
  if (availability === "in_stock") {
    return item.inventorySource === "SUPPLIER_STOCK" && item.stockAvailability === "LIMITED_STOCK"
      ? "Limited stock" : "In stock";
  }
  return "Out of stock";
}

/** Include only real active listings; retain supplier availability rather than
 * assuming a zero quantity means unavailable. Always label on-order offers. */
export function categoryBuyingGuides<T extends GuideListing>(
  category: string,
  listings: readonly T[],
) {
  return (guides[category] ?? []).flatMap(({ term, ...guide }) => {
    const items = listings
      .filter((item) => item.status === "ACTIVE" && !isDemoListing(item.slug)
        && Number.isSafeInteger(item.priceCents) && item.priceCents > 0
        && listingAvailability(item) !== "out_of_stock" && term.test(item.title))
      .sort((a, b) => a.priceCents - b.priceCents || a.id.localeCompare(b.id))
      .slice(0, 6);
    return items.length ? [{ ...guide, items }] : [];
  });
}
