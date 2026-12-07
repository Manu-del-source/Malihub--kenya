import { guardPublicApi } from "@/lib/public-search-guard";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

const SEASONS = new Set(["none", "christmas", "new-year", "eid", "black-friday"]);

export async function GET(request: NextRequest) {
  const limited = await guardPublicApi(request);
  if (limited) return limited;
  const setting = await prisma.siteExperienceSetting.findUnique({ where: { id: "global" } });
  const now = new Date();
  const scheduled = Boolean(setting?.startsAt || setting?.endsAt);
  const withinSchedule =
    !scheduled ||
    (!setting?.startsAt || setting.startsAt <= now) &&
    (!setting?.endsAt || setting.endsAt > now);

  return NextResponse.json({
    season: withinSchedule ? setting?.season ?? "none" : "none",
    message: setting?.message ?? null,
    startsAt: setting?.startsAt?.toISOString() ?? null,
    endsAt: setting?.endsAt?.toISOString() ?? null,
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
  const startsAt = input.startsAt === null || input.startsAt === "" ? null :
    typeof input.startsAt === "string" ? new Date(input.startsAt) : undefined;
  const endsAt = input.endsAt === null || input.endsAt === "" ? null :
    typeof input.endsAt === "string" ? new Date(input.endsAt) : undefined;

  if (!SEASONS.has(season)) {
    return NextResponse.json({ error: "Unsupported seasonal mode" }, { status: 400 });
  }
  if (startsAt === undefined || endsAt === undefined ||
      (startsAt && Number.isNaN(startsAt.getTime())) ||
      (endsAt && Number.isNaN(endsAt.getTime()))) {
    return NextResponse.json({ error: "Enter valid start and end dates" }, { status: 400 });
  }
  if ((startsAt || endsAt) && season === "none") {
    return NextResponse.json({ error: "Choose a seasonal mode before scheduling it" }, { status: 400 });
  }
  if (startsAt && endsAt && endsAt <= startsAt) {
    return NextResponse.json({ error: "End date must be after the start date" }, { status: 400 });
  }

  const setting = await prisma.siteExperienceSetting.upsert({
    where: { id: "global" },
    create: { id: "global", season, message, startsAt, endsAt },
    update: { season, message, startsAt, endsAt },
  });
  return NextResponse.json({
    season: setting.season,
    message: setting.message,
    startsAt: setting.startsAt?.toISOString() ?? null,
    endsAt: setting.endsAt?.toISOString() ?? null,
  });
}
