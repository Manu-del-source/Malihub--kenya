import { z } from "zod";
import { validateProductPriceTiers } from "@/lib/pricing/product-price-tiers";
import { KENYA_COUNTIES, MAX_LISTING_IMAGES } from "@/lib/constants";
import { isOwnCloudinaryImageUrl } from "@/lib/validations/upload-security";
import { boundedArray } from "@/lib/validations/bounded-array";

// Category slugs are database-managed and may be nested or added by admins.
// The server action verifies the selected slug against active categories.
const categorySlug = z.string().trim().min(1).max(80).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Select a valid category");

/**
 * Listing images must be IMAGE deliveries from OUR Cloudinary account — the
 * same URL the in-app uploader returned. This closes two gaps a bare
 * `z.string().url()` leaves open:
 *
 *  - another tenant's Cloudinary (or any external) image being stored and
 *    proxied through our `next/image` allowlist, and
 *  - a `/raw/` or `/video/` Cloudinary delivery of arbitrary content uploaded
 *    through the unsigned preset, which would still sit on our own CDN host.
 *
 * Fails closed when the cloud name is unconfigured, like every check in
 * `upload-security.ts`.
 */
export const listingImageSchema = z.object({
  url: z
    .string()
    .url()
    .refine(isOwnCloudinaryImageUrl, {
      message: "Photos must be uploaded with the in-app image uploader",
    }),
  cloudinaryId: z.string().min(1).max(300),
});

export const listingSchema = z.object({
  title: z.string().trim().min(5, "Title must be at least 5 characters").max(120),
  description: z.string().trim().min(20, "Add a bit more detail (20+ characters)").max(5000),
  categorySlug,
  condition: z.enum(["NEW", "LIKE_NEW", "GOOD", "FAIR"]),
  brand: z.string().trim().max(60).optional().or(z.literal("")),
  size: z.string().trim().max(80).optional().or(z.literal("")),
  sizeSystem: z.enum(["UK", "US", "EU", "CLOTHING", "OTHER"]).optional(),
  availableSizes: z.string().trim().max(250).optional().or(z.literal("")),
  packSize: z.string().trim().max(80).optional().or(z.literal("")),
  priceCents: z.coerce.number().int().min(100, "Price must be at least KSh 1"),
  priceTiers: z.array(z.object({
    minQuantity: z.coerce.number().int().min(2).max(9999),
    unitPriceCents: z.coerce.number().int().min(100),
  })).max(8).default([]),
  isNegotiable: z.boolean().default(false),
  // Exact remaining count. OWN_STOCK requires ≥ 1 (enforced below);
  // SUPPLIER_STOCK may omit it entirely — the service then records 0, which
  // means "exact supplier count unknown", never a fabricated number.
  quantity: z.coerce.number().int().min(0).max(9999).optional(),
  // Where the stock sits. Defaults to OWN_STOCK so every existing API client
  // and test fixture keeps the exact-quantity behaviour it already has.
  inventorySource: z.enum(["OWN_STOCK", "SUPPLIER_STOCK"]).default("OWN_STOCK"),
  // Required for SUPPLIER_STOCK (enforced below); null for OWN_STOCK.
  stockAvailability: z.enum(["IN_STOCK", "LIMITED_STOCK", "AVAILABLE_ON_ORDER", "OUT_OF_STOCK"]).optional(),
  // Optional private supplier details — stored on listing_supplier_details,
  // never exposed to buyers. Blank input clears each field.
  supplierName: z.string().trim().max(120).optional().or(z.literal("")),
  supplierContact: z.string().trim().max(160).optional().or(z.literal("")),
  supplierReferenceCode: z.string().trim().max(80).optional().or(z.literal("")),
  supplierPurchasePriceCents: z.coerce.number().int().min(0).max(999_999_999).optional().or(z.literal("")),
  county: z.enum(KENYA_COUNTIES, { error: "Select a county" }),
  town: z.string().trim().max(80).optional().or(z.literal("")),
  contactPreference: z.enum(["CALL", "WHATSAPP", "CHAT", "ANY"]).default("ANY"),
  images: boundedArray(
    z.array(listingImageSchema)
      .min(1, "Add at least one photo")
      .max(MAX_LISTING_IMAGES, `Up to ${MAX_LISTING_IMAGES} photos`),
    MAX_LISTING_IMAGES,
    `Up to ${MAX_LISTING_IMAGES} photos`
  ),
  status: z.enum(["DRAFT", "ACTIVE"]).default("DRAFT"),
}).superRefine((input, ctx) => {
  try {
    validateProductPriceTiers(input.priceCents, input.priceTiers);
  } catch (error) {
    ctx.addIssue({ code: "custom", path: ["priceTiers"], message: error instanceof Error ? error.message : "Invalid quantity prices." });
  }

  if (input.inventorySource === "OWN_STOCK") {
    // Exact stock is mandatory for own inventory — never blank, never zero.
    // `undefined` stays valid here (older API clients omit the field and the
    // service defaults it to 1); an explicit 0/blank is the form's "cleared
    // input" and must be rejected.
    if (input.quantity != null && input.quantity < 1) {
      ctx.addIssue({
        code: "custom",
        path: ["quantity"],
        message: "Enter the exact available quantity (1 or more).",
      });
    }
    // Availability only makes sense for supplier-sourced stock.
    if (input.stockAvailability) {
      ctx.addIssue({
        code: "custom",
        path: ["stockAvailability"],
        message: "Availability is only set for supplier stock.",
      });
    }
  } else {
    if (!input.stockAvailability) {
      ctx.addIssue({
        code: "custom",
        path: ["stockAvailability"],
        message: "Select the current availability.",
      });
    }
    if (input.quantity != null && input.quantity < 0) {
      ctx.addIssue({
        code: "custom",
        path: ["quantity"],
        message: "Quantity cannot be negative.",
      });
    }
  }
});

export type ListingInput = z.infer<typeof listingSchema>;

export const searchParamsSchema = z.object({
  q: z.string().trim().max(120).optional(),
  category: z.string().optional(),
  county: z.string().optional(),
  town: z.string().optional(),
  brand: z.string().optional(),
  condition: z.enum(["NEW", "LIKE_NEW", "GOOD", "FAIR"]).optional(),
  minPrice: z.coerce.number().int().min(0).optional(),
  maxPrice: z.coerce.number().int().min(0).optional(),
  sort: z.enum(["newest", "price_asc", "price_desc", "most_viewed"]).default("newest"),
  cursor: z.string().optional(),
});

export type SearchParamsInput = z.infer<typeof searchParamsSchema>;
