/** Fixed route buckets only. Never persist a path segment, query string,
 * referrer URL, user-entered search term, or arbitrary caller label. */
export const ANALYTICS_PAGE_GROUPS = [
  "/", "/app", "/marketplace", "/products", "/categories", "/sellers",
  "/search", "/buyer/cart", "/checkout", "/seller-center",
  "/about", "/contact", "/support", "/privacy", "/terms", "/become-a-supplier",
] as const;

export type AnalyticsPageGroup = (typeof ANALYTICS_PAGE_GROUPS)[number];

export function analyticsPageGroup(raw: string): AnalyticsPageGroup | null {
  if (!raw.startsWith("/") || raw.startsWith("//") || raw.length > 300) return null;
  const path = (raw.split(/[?#]/, 1)[0] ?? "").replace(/\/$/, "") || "/";
  if ((ANALYTICS_PAGE_GROUPS as readonly string[]).includes(path)) {
    return path as AnalyticsPageGroup;
  }
  // Dynamic storefront records are grouped; identifiers never cross the boundary.
  if (/^\/(?:products|marketplace)\/[^/]+$/.test(path)) return "/products";
  if (/^\/categories\/[^/]+$/.test(path)) return "/categories";
  if (/^\/sellers\/[^/]+$/.test(path)) return "/sellers";
  return null; // auth, admin, private account/order/message routes, unknown routes
}
