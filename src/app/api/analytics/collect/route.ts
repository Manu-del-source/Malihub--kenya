import { createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { rateLimit } from "@/lib/rate-limit";
import { verifySameOrigin } from "@/lib/csrf";
import { getCurrentUser, isAdministratorRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ALLOWED_EVENTS = new Set(["page_view", "product_view", "search", "add_to_cart", "checkout_started", "interaction", "heartbeat"]);

function deviceFromUserAgent(value: string): string {
  if (/tablet|ipad/i.test(value)) return "tablet";
  if (/mobile|android|iphone/i.test(value)) return "mobile";
  if (/windows|macintosh|linux|x11/i.test(value)) return "desktop";
  return "unknown";
}

export async function POST(request: NextRequest) {
  if (request.cookies.get("mh_consent")?.value !== "all") {
    return new NextResponse(null, { status: 204 });
  }
  const csrf = verifySameOrigin(request);
  if (csrf) return csrf;
  if (request.headers.get("sec-fetch-site") === "cross-site") return NextResponse.json({ error: "Invalid site" }, { status: 403 });
  if (Number(request.headers.get("content-length") ?? 0) > 2048) return NextResponse.json({ error: "Payload too large" }, { status: 413 });

  // Bound writes independently of the caller-controlled visitor ID.
  // Only the platform-provided address is used, and it is never persisted.
  try {
    const source = request.headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() || "unknown";
    const [sourceLimit, globalLimit] = await Promise.all([
      rateLimit.analyticsSource(createHash("sha256").update(source).digest("hex")), rateLimit.analyticsGlobal(),
    ]);
    if (!sourceLimit.success || !globalLimit.success) return new NextResponse(null, { status: 429 });
  } catch {
    return new NextResponse(null, { status: 503 });
  }
  // Discard authenticated staff activity even on public storefront pages.
  try {
    const user = (await getCurrentUser())?.user;
    if (user && isAdministratorRole(user.role)) return new NextResponse(null, { status: 204 });
  } catch {
    // Analytics must not prevent shopping; skip when identity cannot be checked.
    return new NextResponse(null, { status: 204 });
  }
  let body: unknown;
  try {
    const raw = await request.text();
    if (Buffer.byteLength(raw, "utf8") > 2048) return new NextResponse(null, { status: 413 });
    body = JSON.parse(raw);
  } catch { return NextResponse.json({ error: "Invalid JSON" }, { status: 400 }); }
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Invalid event" }, { status: 400 });
  const input = body as Record<string, unknown>;
  const visitorId = typeof input.visitorId === "string" ? input.visitorId : "";
  const eventName = typeof input.eventName === "string" ? input.eventName : "";
  const pagePath = typeof input.pagePath === "string" ? input.pagePath : "";
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(visitorId) || !ALLOWED_EVENTS.has(eventName)) return NextResponse.json({ error: "Invalid event" }, { status: 400 });
  if (!pagePath.startsWith("/") || pagePath.startsWith("//") || pagePath.startsWith("/admin") || pagePath.length > 300) return NextResponse.json({ error: "Invalid page path" }, { status: 400 });

  const visitorHash = createHash("sha256").update(visitorId).digest("hex");
  const recentCount = await prisma.siteAnalyticsEvent.count({ where: { visitorHash, createdAt: { gte: new Date(Date.now() - 60_000) } } });
  if (recentCount >= 60) return NextResponse.json({ ok: false }, { status: 429 });

  let referrerHost: string | null = null;
  if (typeof input.referrer === "string" && input.referrer) {
    try { referrerHost = new URL(input.referrer).hostname.slice(0, 120); } catch { referrerHost = null; }
  }
  const rawData = input.data && typeof input.data === "object" ? input.data as Record<string, unknown> : {};
  const label = typeof rawData.label === "string" ? rawData.label.replaceAll(String.fromCharCode(10), " ").replaceAll(String.fromCharCode(13), " ").replaceAll("<", " ").replaceAll(">", " ").replace(new RegExp("[A-Z0-9._%+-]+@[A-Z0-9.-]+[.][A-Z]{2,}", "gi"), "[email]").replace(new RegExp("[0-9+(). -]{9,}", "g"), "[number]").slice(0, 80) : undefined;

  await prisma.siteAnalyticsEvent.create({
    data: {
      visitorHash,
      eventName,
      pagePath: (pagePath.split("?")[0] ?? "/").slice(0, 300),
      referrerHost,
      deviceType: deviceFromUserAgent(request.headers.get("user-agent") ?? ""),
      eventData: label ? { label } : undefined,
    },
  });
  return NextResponse.json({ ok: true }, { status: 202 });
}
