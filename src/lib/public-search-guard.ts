import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { rateLimit, type RateLimitResult } from "@/lib/rate-limit";
import { requestSource } from "@/lib/request-source";

async function guard(request: Pick<NextRequest, "headers">, check: (source: string) => Promise<RateLimitResult>, error: string) {
  try {
    const result = await check(requestSource(request.headers));
    if (!result.success) return NextResponse.json({ success: false, error }, {
      status: 429, headers: { "Retry-After": String(Math.max(1, Math.ceil((result.reset - Date.now()) / 1000))) },
    });
  } catch {
    // Public, low-risk reads remain available during Redis outages.
  }
  return null;
}

export function guardPublicApi(request: Pick<NextRequest, "headers">) {
  return guard(request, rateLimit.api, "Too many requests.");
}

export async function guardPublicSearch(request: NextRequest): Promise<NextResponse | null> {
  return await guardPublicApi(request) ?? await guard(request, rateLimit.search, "Too many search requests.");
}
