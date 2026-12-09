import { prisma } from "@/lib/prisma";
import { logServerError } from "@/lib/safe-log";
import { merchantProductSelect, merchantProductWhere, renderMerchantFeed } from "@/lib/seo/merchant-feed";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const products = await prisma.product.findMany({
      where: merchantProductWhere,
      select: merchantProductSelect,
      orderBy: { id: "asc" },
    });
    const baseUrl = process.env.NEXT_PUBLIC_APP_URL ?? "https://www.malihubke.online";
    return new Response(renderMerchantFeed(products, baseUrl), {
      headers: {
        "Content-Type": "application/xml; charset=utf-8",
        "Cache-Control": "public, s-maxage=300",
        "X-Robots-Tag": "noindex",
      },
    });
  } catch (error) {
    // A successful empty feed during a database outage would remove live offers.
    logServerError("[merchant-feed] catalogue unavailable", error);
    return new Response("Product feed temporarily unavailable", {
      status: 503,
      headers: { "Cache-Control": "no-store", "Retry-After": "300" },
    });
  }
}
