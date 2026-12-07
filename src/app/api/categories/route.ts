import { guardPublicApi } from "@/lib/public-search-guard";
import { NON_DEMO_LISTING } from "@/lib/catalog/demo-listings";
import { logServerError } from "@/lib/safe-log";
import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET(request: NextRequest) {
  const limited = await guardPublicApi(request);
  if (limited) return limited;
  try {
    const categories = await prisma.category.findMany({
      where: { isActive: true, slug: { notIn: ["vehicles", "property"] } },
      orderBy: { sortOrder: "asc" },
      select: {
        id: true,
        name: true,
        slug: true,
        iconName: true,
        parentId: true,
        _count: { select: { products: { where: { status: "ACTIVE", ...NON_DEMO_LISTING } } } },
      },
    });

    return NextResponse.json({
      success: true,
      data: categories.map((c: (typeof categories)[number]) => ({
        id: c.id,
        name: c.name,
        slug: c.slug,
        iconName: c.iconName,
        parentId: c.parentId,
        listingCount: c._count.products,
      })),
    });
  } catch (error) {
    logServerError("GET /api/categories failed", error);
    return NextResponse.json({ success: false, error: "Couldn't load categories." }, { status: 500 });
  }
}
