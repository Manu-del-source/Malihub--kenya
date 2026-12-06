import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { Toaster } from "sonner";
import { ThemeProvider } from "@/providers/theme-provider";
import { QueryProvider } from "@/providers/query-provider";
import { ConsentGatedAnalytics, CookieBanner } from "@/components/cookie-consent";
import { SiteAnalyticsTracker } from "@/components/site-analytics-tracker";
import { SeasonalExperience } from "@/components/seasonal-experience";
import { PwaInstallPrompt } from "@/components/pwa-install-prompt";
import "./globals.css";

/**
 * Type system (finalized in Phase 3):
 * - Fraunces (display) — a warm, optical-size-aware serif used ONLY for
 *   large headlines, set with restraint. Gives the premium/editorial read
 *   Apple/Airbnb-tier marketing sites have, without leaning on the generic
 *   "cream + serif + terracotta" template — our canvas is dark ink, not
 *   cream, and the accent is a golder copper, not terracotta.
 * - Plus Jakarta Sans (body/UI) — geometric but slightly rounded, reads
 *   cleanly at small sizes for nav, buttons, form labels, and body copy.
 * - JetBrains Mono (data) — tabular figures for prices and stat counters,
 *   so numbers align and feel deliberately "data-like" rather than prose.
 *
 * * The fonts are self-hosted (src/app/fonts, see the README there) rather than
 * loaded through next/font/google. Do not switch these back to next/font/google.
 */
const fraunces = localFont({
  src: "./fonts/fraunces-latin-variable.woff2",
  variable: "--font-display",
  display: "swap",
  weight: "100 900",
  style: "normal",
  adjustFontFallback: "Times New Roman",
});

const plusJakarta = localFont({
  src: "./fonts/plus-jakarta-sans-latin-variable.woff2",
  variable: "--font-sans",
  display: "swap",
  weight: "200 800",
  style: "normal",
});

const jetbrainsMono = localFont({
  src: "./fonts/jetbrains-mono-latin-variable.woff2",
  variable: "--font-mono",
  display: "swap",
  weight: "400 500",
  style: "normal",
});

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL ?? "https://www.malihubke.online"),
  title: {
    default: "MaliHub Kenya — Online Marketplace to Buy and Sell in Kenya",
    template: "%s | MaliHub Kenya",
  },
  description:
    "Discover products on MaliHub, a Kenyan online marketplace connecting buyers with independent sellers. Browse fashion, electronics, home items, books and more, with listings from across Kenya.",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/pwa-icon-192", type: "image/png", sizes: "192x192" },
      { url: "/pwa-icon-512", type: "image/png", sizes: "512x512" },
      { url: "/icon.svg", type: "image/svg+xml" },
    ],
    apple: [{ url: "/apple-icon", type: "image/png", sizes: "180x180" }],
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "MaliHub",
  },
  keywords: [
    "Kenya marketplace",
    "buy and sell Kenya",
    "Kenya online shopping",
    "online marketplace Kenya",
    "classifieds Kenya",
  ],
  openGraph: {
    type: "website",
    locale: "en_KE",
    siteName: "MaliHub Kenya",
    title: "MaliHub Kenya — Online Marketplace to Buy and Sell in Kenya",
    description:
      "Discover products and connect with independent sellers across Kenya on the MaliHub online marketplace.",
  },
  twitter: {
    card: "summary_large_image",
  },
  robots: {
    index: true,
    follow: true,
  },
};

export const viewport: Viewport = {
  themeColor: "#0A0A0A",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* Runs before hydration to avoid a light/dark flash on load. */}
        <script
          dangerouslySetInnerHTML={{
            __html: `
              (function () {
                try {
                  var light = window.matchMedia('(prefers-color-scheme: light)').matches;
                  document.documentElement.classList.toggle('dark', !light);
                  document.documentElement.style.colorScheme = light ? 'light' : 'dark';
                } catch (e) {}
              })();
            `,
          }}
        />
      </head>
      <body
        className={`${fraunces.variable} ${plusJakarta.variable} ${jetbrainsMono.variable} font-sans antialiased`}
      >
        <ThemeProvider>
          <QueryProvider>
            <SeasonalExperience />
            {children}
            <PwaInstallPrompt />
            <SiteAnalyticsTracker />
            <Toaster
              position="top-center"
              richColors
              closeButton
              theme="system"
            />
          </QueryProvider>
          <ConsentGatedAnalytics />
          <CookieBanner />
        </ThemeProvider>
      </body>
    </html>
  );
}
