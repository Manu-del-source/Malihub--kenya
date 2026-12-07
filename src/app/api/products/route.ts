import { guardPublicSearch } from "@/lib/public-search-guard";
import { logServerError } from "@/lib/safe-log";
import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { verifySameOrigin } from "@/lib/csrf";
import { listingSchema, searchParamsSchema } from "@/lib/validations/listing";
import { formatRetryAfter, rateLimit } from "@/lib/rate-limit";
import { searchListings } from "@/services/search-service";
import { createListing, ListingServiceError } from "@/services/listing-service";

export async function GET(request: NextRequest) {
  const limited = await guardPublicSearch(request);
  if (limited) return limited;
  const { searchParams } = new URL(request.url);
  const parsed = searchParamsSchema.safeParse(Object.fromEntries(searchParams));
  if (!parsed.success) {
    return NextResponse.json({ success: false, error: "Invalid query parameters" }, { status: 400 });
  }

  try {
    const result = await searchListings(parsed.data);
    return NextResponse.json({ success: true, data: result });
  } catch (error) {
    logServerError("GET /api/products failed", error);
    return NextResponse.json({ success: false, error: "Couldn't load listings." }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const csrf = verifySameOrigin(request);
  if (csrf) return csrf;

  const user = (await getCurrentUser())?.user;
  if (!user) {
    return NextResponse.json({ success: false, error: "Sign in required." }, { status: 401 });
  }

  const seller = await prisma.seller.findUnique({ where: { userId: user.id }, select: { id: true } });
  if (!seller) {
    return NextResponse.json(
      { success: false, error: "Complete your seller setup before listing an item." },
      { status: 403 }
    );
  }

  // Listing creation is the expensive write (validation, stock reservation,
  // rows, search index); bound it per seller. The GET above stays unlimited —
  // the public catalog is not what this protects against.
  const limit = await rateLimit.listingCreate(seller.id);
  if (!limit.success) {
    return NextResponse.json(
      {
        success: false,
        error: `Too many listings created. Try again ${formatRetryAfter(limit.reset)}.`,
        code: "rate_limited",
      },
      {
        status: 429,
        headers: { "Retry-After": String(Math.ceil((limit.reset - Date.now()) / 1000)) },
      }
    );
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
    const product = await createListing(user.id, seller.id, parsed.data);
    return NextResponse.json({ success: true, data: { id: product.id, slug: product.slug } }, { status: 201 });
  } catch (error) {
    if (error instanceof ListingServiceError) {
      return NextResponse.json({ success: false, error: error.message }, { status: 400 });
    }
    logServerError("POST /api/products failed", error);
    return NextResponse.json({ success: false, error: "Something went wrong." }, { status: 500 });
  }
}
