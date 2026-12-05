import { randomUUID } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { importSchema, uuidSchema } from "@/lib/validations/dropshipping";
import { verifySameOrigin } from "@/lib/csrf";
import { prisma } from "@/lib/prisma";
import { slugify } from "@/utils";
import {
  isPrismaErrorCode,
  logSafeError,
  requireAdminActor,
  requireVerifiedSeller,
} from "@/lib/dropshipping/http";
import { classifySupplierAvailability } from "@/lib/dropshipping/availability";
import { readDropshippingConfig } from "@/lib/dropshipping/config";
import { storeSupplierListingCost } from "@/services/dropshipping-pricing-service";
import { logAuditEvent } from "@/services/audit-service";

/**
 * Creates a draft listing from an administrator's own private source.
 * The admin must also own a verified seller profile. A seller ID is never
 * accepted from the request, preventing admins from creating listings for
 * arbitrary accounts. Private sources are not exposed through shared seller
 * catalogue endpoints.
 */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const csrf = verifySameOrigin(request);
  if (csrf) return csrf;

  const guard = await requireAdminActor();
  if (!guard.ok) return guard.response;

  const parsed = importSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { success: false, error: "Invalid input", fieldErrors: parsed.error.flatten().fieldErrors },
      { status: 400 },
    );
  }

  try {
    const seller = await requireVerifiedSeller(prisma, guard.actor);
    if (seller instanceof NextResponse) return seller;

    const { id: supplierProductId } = await context.params;
    if (!uuidSchema.safeParse(supplierProductId).success) {
      return NextResponse.json({ success: false, error: "Private supplier product is unavailable." }, { status: 404 });
    }

    const [source, category, existing] = await Promise.all([
      prisma.supplierProduct.findFirst({
        where: {
          id: supplierProductId,
          isActive: true,
          approvalStatus: "APPROVED",
          supplier: { status: "APPROVED", isPrivate: true },
        },
        select: {
          id: true,
          title: true,
          description: true,
          stockStatus: true,
          availableQuantity: true,
          stockVerifiedAt: true,
          lastSyncedAt: true,
          costStatus: true,
          supplier: { select: { status: true, deliveryEstimateMaxDays: true } },
        },
      }),
      prisma.category.findUnique({
        where: { slug: parsed.data.categorySlug, isActive: true },
        select: { id: true },
      }),
      prisma.product.findFirst({
        where: { sellerId: seller.id, supplierProductId, status: { not: "REMOVED" } },
        select: { id: true, slug: true },
      }),
    ]);

    if (!source) {
      return NextResponse.json({ success: false, error: "Private supplier product is unavailable or not approved." }, { status: 404 });
    }
    if (!category) {
      return NextResponse.json({ success: false, error: "Select a valid active category." }, { status: 400 });
    }
    if (existing) {
      return NextResponse.json(
        { success: false, error: "You have already created a listing from this source.", data: existing },
        { status: 409 },
      );
    }

    const availability = classifySupplierAvailability({
      supplierStatus: source.supplier.status,
      approvalStatus: "APPROVED",
      isActive: true,
      stockStatus: source.stockStatus,
      availableQuantity: source.availableQuantity,
      stockVerifiedAt: source.stockVerifiedAt,
      lastSyncedAt: source.lastSyncedAt,
      maxAgeHours: readDropshippingConfig().stockMaxAgeHours,
    });
    if (!availability.canImport) {
      return NextResponse.json(
        { success: false, error: "Confirm current supplier availability before creating this listing.", availability },
        { status: 409 },
      );
    }

    const product = await prisma.product.create({
      data: {
        ownerId: guard.actor.id,
        sellerId: seller.id,
        categoryId: category.id,
        supplierProductId: source.id,
        title: source.title,
        slug: `${slugify(source.title)}-${randomUUID().slice(0, 8)}`,
        description: source.description?.trim()
          ? `${source.description.trim()}\n\nAvailability is confirmed before fulfilment. Delivery estimates may vary.`
          : "Availability is confirmed before fulfilment. Delivery estimates may vary.",
        priceCents: parsed.data.priceCents,
        isNegotiable: false,
        condition: "NEW",
        quantity: parsed.data.quantity,
        contactPreference: "ANY",
        county: parsed.data.county,
        subCounty: parsed.data.town,
        status: "DRAFT",
        publishedAt: null,
      },
      select: { id: true, title: true, slug: true, status: true, priceCents: true, createdAt: true },
    });

    let pricing: {
      estimatedGrossProfitCents: number;
      marginBps: number;
      isEstimate: boolean;
      warnings: string[];
    } | null = null;
    try {
      const breakdown = await storeSupplierListingCost(prisma, {
        productId: product.id,
        supplierProductId: source.id,
        sellerId: seller.id,
        categoryId: category.id,
        retailPriceCents: parsed.data.priceCents,
        sellerFulfilmentCostCents: parsed.data.sellerFulfilmentCostCents,
      });
      pricing = {
        estimatedGrossProfitCents: breakdown.estimatedGrossProfitCents,
        marginBps: breakdown.marginBps,
        isEstimate: breakdown.isEstimate,
        warnings: breakdown.warnings,
      };
    } catch (error) {
      logSafeError("Private supplier listing cost snapshot failed", error);
    }

    await logAuditEvent({
      action: "listing.created",
      actorId: guard.actor.id,
      actorEmail: guard.actor.email,
      targetType: "product",
      targetId: product.id,
      metadata: { status: "DRAFT", supplierProductId: source.id, sourceType: "PRIVATE_LOCAL", availability: availability.level },
    }).catch(() => undefined);

    return NextResponse.json({
      success: true,
      data: product,
      pricing,
      availability,
      message: "Created as a draft for your seller account. Add a product image and review the margin before publishing.",
    }, { status: 201 });
  } catch (error) {
    if (isPrismaErrorCode(error, "P2002")) {
      return NextResponse.json({ success: false, error: "You have already created a listing from this source." }, { status: 409 });
    }
    logSafeError("POST /api/admin/private-sourcing/supplier-products/[id]/create-listing failed", error);
    return NextResponse.json({ success: false, error: "Unable to create private-source listing." }, { status: 500 });
  }
}
