import { guardPublicApi } from "@/lib/public-search-guard";
import { logServerError } from "@/lib/safe-log";
import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { PUBLIC_PRODUCT_SELECT, toPublicProduct } from "@/lib/catalog/public-product";
import { verifySameOrigin } from "@/lib/csrf";
import { isDemoListing } from "@/lib/catalog/demo-listings";
import { canViewListing, isPublicListingStatus } from "@/lib/listing-visibility";
import { listingSchema } from "@/lib/validations/listing";
import { updateListing, deleteListing, ListingServiceError } from "@/services/listing-service";

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const limited = await guardPublicApi(request);
  if (limited) return limited;
  const { id } = await params;

  try {
    // This route is addressed by UUID (PATCH/DELETE need it), but public
    // callers sometimes probe it with a slug (/api/products/<slug>).
    // findUnique({where:{id:<slug>}}) throws a Prisma malformed-UUID error
    // and leaks a 500. Resolve slug & uuid separately instead.
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
    const product = isUuid
      ? await prisma.product.findUnique({
          where: { id },
          select: { ...PUBLIC_PRODUCT_SELECT, ownerId: true, owner: { select: { role: true } } },
        })
      : await prisma.product.findFirst({
          where: { slug: id },
          select: { ...PUBLIC_PRODUCT_SELECT, ownerId: true, owner: { select: { role: true } } },
        });

    if (!product) {
      return NextResponse.json({ success: false, error: "Listing not found." }, { status: 404 });
    }

    // Keep the anonymous fast path for public listings: ACTIVE/SOLD products
    // from verified sellers or admin-owned catalogue entries. Resolve the
    // viewer only for unpublished or otherwise private listings.
    const publicListing =
      !isDemoListing(product.slug) && isPublicListingStatus(product.status) &&
      (product.seller.verificationStatus === "VERIFIED" ||
        product.owner.role === "ADMIN" ||
        product.owner.role === "SUPER_ADMIN");
    if (!publicListing) {
      const viewer = (await getCurrentUser())?.user;
      if (!canViewListing({ ...product, ownerRole: product.owner.role }, viewer)) {
        return NextResponse.json({ success: false, error: "Listing not found." }, { status: 404 });
      }
    }

    return NextResponse.json({ success: true, data: toPublicProduct(product) });
  } catch (error) {
    logServerError("GET /api/products/[id] failed", error);
    return NextResponse.json({ success: false, error: "Couldn't load listing." }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const csrf = verifySameOrigin(request);
  if (csrf) return csrf;

  const { id } = await params;
  const user = (await getCurrentUser())?.user;
  if (!user) {
    return NextResponse.json({ success: false, error: "Sign in required." }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const parsed = listingSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { success: false, error: "Invalid input", fieldErrors: parsed.error.flatten().fieldErrors },
      { status: 400 }
    );
  }

  try {
    // Publishing is gated by the seller's database-backed verification state,
    // even when this REST route is called directly rather than through the UI.
    if (parsed.data.status === "ACTIVE") {
      const seller = await prisma.seller.findUnique({
        where: { userId: user.id },
        select: { verificationStatus: true },
      });
      if (seller?.verificationStatus !== "VERIFIED") {
        return NextResponse.json(
          { success: false, error: "Complete seller verification before publishing a listing." },
          { status: 403 }
        );
      }
    }

    // Ownership is asserted inside updateListing against the *session* user —
    // the request never names a seller or owner.
    const product = await updateListing(id, user.id, parsed.data);
    return NextResponse.json({ success: true, data: { id: product.id, slug: product.slug } });
  } catch (error) {
    if (error instanceof ListingServiceError) {
      return NextResponse.json({ success: false, error: error.message }, { status: 403 });
    }
    logServerError("PATCH /api/products/[id] failed", error);
    return NextResponse.json({ success: false, error: "Something went wrong." }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const csrf = verifySameOrigin(request);
  if (csrf) return csrf;

  const { id } = await params;
  const user = (await getCurrentUser())?.user;
  if (!user) {
    return NextResponse.json({ success: false, error: "Sign in required." }, { status: 401 });
  }

  try {
    await deleteListing(id, user.id);
    return NextResponse.json({ success: true, data: null });
  } catch (error) {
    if (error instanceof ListingServiceError) {
      return NextResponse.json({ success: false, error: error.message }, { status: 403 });
    }
    logServerError("DELETE /api/products/[id] failed", error);
    return NextResponse.json({ success: false, error: "Something went wrong." }, { status: 500 });
  }
}
