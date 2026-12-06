import type { NextConfig } from "next";
import { resolveChatWebSocketBase } from "./src/lib/chat/ws-config";

/**
 * Security response headers.
 *
 * ─── CSP ────────────────────────────────────────────────────────────────────
 * Allowlist, built from what the app ACTUALLY loads (audited, not guessed):
 *
 *  - scripts: our own bundles, Next.js inline flight/style tags (App Router
 *    requires 'unsafe-inline' for RSC script tags — a known residual, see
 *    .audit/), Paystack InlineJS (checkout), the Cloudinary upload widget's loader, and Google Tag Manager for the configured
 *    Google Analytics tag.
 *  - connect: Paystack API + checkout host, Cloudinary's upload endpoint/CDN,
 *    and Google Analytics collection endpoints. Supabase was dropped here in
 *    Phase 4 of docs/SUPABASE-REMOVAL-PLAN.md: the browser no longer talks to
 *    it at all (avatars go through POST /api/avatar/upload, chat realtime goes
 *    through our own POST /api/chat/ws-ticket + the FastAPI WebSocket), so no
 *    `*.supabase.co` / `wss://*.supabase.co` origin is needed.
 *  - images: our own, data/blob (picker previews), Cloudinary, Google Analytics
 *    audience endpoints, Google profile avatars, `images.unsplash.com` (demo
 *    seed product photos in prisma/seed-demo.ts), and `*.supabase.co` —
 *    legacy-only, for avatars
 *    still hosted in the old Supabase bucket until the avatar migration in
 *    scripts/migrate-avatars-to-cloudinary.mjs is verified in production.
 *  - frames: same-origin only, plus Paystack's checkout host. The Cloudinary
 *    upload widget opens its UI in a POPUP window (its own origin, outside
 *    our CSP's frame-src), so no Cloudinary frame entry is needed.
 *
 * ─── HSTS ───────────────────────────────────────────────────────────────────
 * Browsers ignore HSTS on plain HTTP and localhost, so this is a no-op in
 * dev and takes effect behind the HTTPS deployment. One year, subdomains.
 */
// This public destination must be present at build time, like other
// NEXT_PUBLIC_ configuration. CSP permits no other WebSocket origin.
const chatWebSocketOrigin = resolveChatWebSocketBase(process.env.NEXT_PUBLIC_CHAT_WS_BASE_URL)?.origin;

const SECURITY_HEADERS: { key: string; value: string }[] = [
  {
    key: "Content-Security-Policy",
    value: [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' https://js.paystack.co https://upload-widget.cloudinary.com https://www.googletagmanager.com",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob: https://res.cloudinary.com https://*.supabase.co https://lh3.googleusercontent.com https://stats.g.doubleclick.net https://www.google.co.ke",
      "font-src 'self' data:",
      ["connect-src 'self' https://api.paystack.co https://checkout.paystack.com https://api.cloudinary.com https://res.cloudinary.com https://www.google.com https://analytics.google.com https://stats.g.doubleclick.net", chatWebSocketOrigin].filter(Boolean).join(" "),
      "frame-src 'self' https://checkout.paystack.com https://upload-widget.cloudinary.com",
      "object-src 'none'",
      "frame-ancestors 'self'",
      "base-uri 'self'",
      "form-action 'self'",
      "upgrade-insecure-requests",
    ].join("; "),
  },
  {
    key: "Strict-Transport-Security",
    value: "max-age=31536000; includeSubDomains",
  },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(self)",
  },
];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  experimental: {
    // NOTE: typedRoutes is off on purpose. It fights plain-string hrefs built
    // from URLSearchParams (`/search?${params}`), which the hero search bar
    // and the upcoming search page both rely on. Worth revisiting later with
    // explicit `Route` casts if compile-time route safety becomes a priority.
    serverActions: {
      bodySizeLimit: "5mb",
    },
  },
  images: {
    formats: ["image/avif", "image/webp"],
    // Every entry is a host the app actually serves from. `next/image`
    // refuses anything outside this list at runtime, so the allowlist is
    // enforced, not advisory.
    remotePatterns: [
      {
        protocol: "https",
        hostname: "res.cloudinary.com",
        pathname: "/**",
      },
      {
        protocol: "https",
        hostname: "*.supabase.co",
        pathname: "/storage/v1/object/public/**",
        // LEGACY avatars only. Nothing uploads here since Phase 2 (avatars are
        // written to Cloudinary); this entry keeps pre-migration avatars
        // renderable and comes out once the avatar migration is verified in
        // production. See docs/SUPABASE-REMOVAL-PLAN.md §3 and §6.
      },
      {
        protocol: "https",
        hostname: "lh3.googleusercontent.com",
      },
      {
        protocol: "https",
        hostname: "images.unsplash.com",
        pathname: "/**",
        // Demo seed product photos only (prisma/seed-demo.ts). Remove this
        // entry when the demo data is wiped and real seller uploads (which
        // go to Cloudinary) are the only listing images.
      },
    ],
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: SECURITY_HEADERS,
      },
    ];
  },
  async redirects() {
    return [];
  },
};

export default nextConfig;
