import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

const SEASONS = new Set(["none", "christmas", "new-year", "eid", "black-friday"]);

export async function GET() {
  const setting = await prisma.siteExperienceSetting.findUnique({ where: { id: "global" } });
  return NextResponse.json({
    season: setting?.season ?? "none",
    message: setting?.message ?? null,
  }, {
    headers: { "Cache-Control": "no-store, max-age=0" },
  });
}

export async function PUT(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (!origin || origin !== request.nextUrl.origin) {
    return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  }

  const { requireAdministrator } = await import("@/lib/auth");
  await requireAdministrator();

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Invalid settings" }, { status: 400 });
  }
  const input = body as Record<string, unknown>;
  const season = typeof input.season === "string" ? input.season : "";
  const message = typeof input.message === "string" ? input.message.trim().slice(0, 120) : null;
  if (!SEASONS.has(season)) {
    return NextResponse.json({ error: "Unsupported seasonal mode" }, { status: 400 });
  }

  const setting = await prisma.siteExperienceSetting.upsert({
    where: { id: "global" },
    create: { id: "global", season, message },
    update: { season, message },
  });
  return NextResponse.json({ season: setting.season, message: setting.message });
}
