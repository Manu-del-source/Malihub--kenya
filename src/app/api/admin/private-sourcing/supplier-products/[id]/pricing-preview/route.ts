import { NextResponse, type NextRequest } from "next/server";
import { pricingPreviewSchema, uuidSchema } from "@/lib/validations/dropshipping";
import { verifySameOrigin } from "@/lib/csrf";
import { prisma } from "@/lib/prisma";
import { requireAdminActor, requireVerifiedSeller, logSafeError } from "@/lib/dropshipping/http";
import { computeSupplierPricing } from "@/services/dropshipping-pricing-service";
import { PricingError } from "@/lib/dropshipping/pricing";

/** Read-only, admin-only estimate for private supplier quotes, even before approval. */
export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const csrf = verifySameOrigin(request);
  if (csrf) return csrf;
  const guard = await requireAdminActor();
  if (!guard.ok) return guard.response;
  const { id } = await context.params;
  const parsed = pricingPreviewSchema.safeParse(await request.json().catch(() => null));
  if (!uuidSchema.safeParse(id).success || !parsed.success || !parsed.data.categorySlug) {
    return NextResponse.json({ success: false, error: "Select a category and enter a valid selling price and fulfilment cost." }, { status: 400 });
  }
  try {
    const seller = await requireVerifiedSeller(prisma, guard.actor);
    if (seller instanceof NextResponse) return seller;
    const category = await prisma.category.findFirst({
      where: { slug: parsed.data.categorySlug, isActive: true }, select: { id: true },
    });
    if (!category) return NextResponse.json({ success: false, error: "Select an active category." }, { status: 400 });
    const { breakdown } = await computeSupplierPricing(prisma, {
      supplierProductId: id, sellerId: seller.id, categoryId: category.id,
      retailPriceCents: parsed.data.priceCents,
      sellerFulfilmentCostCents: parsed.data.sellerFulfilmentCostCents,
      privateAdminPreview: true,
    });
    return NextResponse.json({ success: true, data: breakdown }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof PricingError) return NextResponse.json({ success: false, error: error.message }, { status: 400 });
    if (error instanceof Error && error.message === "supplier_product_unavailable") {
      return NextResponse.json({ success: false, error: "Private supplier quote is unavailable for pricing." }, { status: 404 });
    }
    logSafeError("Private supplier pricing preview failed", error);
    return NextResponse.json({ success: false, error: "Unable to estimate profit." }, { status: 500 });
  }
}
