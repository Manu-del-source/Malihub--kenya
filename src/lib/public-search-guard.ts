import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { rateLimit } from "@/lib/rate-limit";

export async function guardPublicSearch(request: NextRequest): Promise<NextResponse | null> {
  // Vercel supplies this header; do not trust arbitrary X-Forwarded-For.
  const source = request.headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  try {
    const result = await rateLimit.search(source);
    if (!result.success) return NextResponse.json({ success: false, error: "Too many search requests." }, {
      status: 429, headers: { "Retry-After": String(Math.max(1, Math.ceil((result.reset - Date.now()) / 1000))) },
    });
  } catch {
    // Search is public and read-only; keep catalogue available if Redis has an outage.
  }
  return null;
}
