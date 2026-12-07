import "server-only";

/** Vercel sets this header at ingress. Never trust caller-supplied forwarding headers. */
export function requestSource(headers: Pick<Headers, "get">): string {
  return headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() || "unknown";
}
