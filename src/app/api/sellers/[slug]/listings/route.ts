import { guardPublicApi } from "@/lib/public-search-guard";
import { logServerError } from "@/lib/safe-log";
import { NextResponse, type NextRequest } from "next/server";
import { getPublicStorefront } from "@/lib/catalog/seller-storefront";

export async function GET(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const limited = await guardPublicApi(request);
  if (limited) return limited;
  try {
    const store = await getPublicStorefront((await params).slug);
    if (!store) return NextResponse.json({ success: false, error: "Seller not found." }, { status: 404 });
    const { seller, listings } = store;
    return NextResponse.json({ success: true, data: { seller: {
      businessName: seller.businessName, verificationStatus: seller.verificationStatus,
      ratingAverage: Number(seller.ratingAverage), ratingCount: seller.ratingCount, county: seller.county,
    }, listings } });
  } catch (error) {
    logServerError("GET /api/sellers/[slug]/listings failed", error);
    return NextResponse.json({ success: false, error: "Couldn't load seller listings." }, { status: 500 });
  }
}
