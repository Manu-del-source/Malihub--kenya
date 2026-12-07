import "server-only";
import { NextResponse, type NextRequest } from "next/server";

/**
 * Next.js Server Actions verify the request's Origin header against the
 * deployment's own origin automatically (has since 13.4, and is the exact
 * mechanism CVE-2025-29927 concerned itself with at the middleware layer —
 * see ARCHITECTURE.md §11a). Our own Server Actions (every actions.ts file
 * under (dashboard), (auth), and (marketplace)) inherit that for free.
 *
 * Plain Route Handlers under /api/* do not get this automatically — a
 * <form> or fetch() from a different origin can hit them same as any
 * same-origin request unless we check. This guard is for exactly that:
 * apply it at the top of any mutating (POST/PATCH/PUT/DELETE) API route.
 * GET routes never need it (CSRF is about *state-changing* requests).
 */
export function verifySameOrigin(request: NextRequest): NextResponse | null {
  const origin = request.headers.get("origin");
  if (!origin) {
    return NextResponse.json({ success: false, error: "Missing Origin header." }, { status: 403 });
  }

  const configuredOrigin = process.env.NEXT_PUBLIC_APP_URL;
  if (!configuredOrigin && process.env.NODE_ENV === "production") {
    // Never derive the trusted origin from the request's own Host header.
    return NextResponse.json({ success: false, error: "Server misconfigured." }, { status: 503 });
  }
  const allowedOrigin = configuredOrigin ?? request.nextUrl.origin;

  let requestOrigin: string;
  let trustedOrigin: string;
  try {
    requestOrigin = new URL(origin).origin;
    trustedOrigin = new URL(allowedOrigin).origin;
  } catch {
    return NextResponse.json({ success: false, error: "Invalid Origin header." }, { status: 403 });
  }

  if (requestOrigin !== trustedOrigin) {
    return NextResponse.json({ success: false, error: "Cross-origin request rejected." }, { status: 403 });
  }

  return null;
}
