"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

function isInstalledApp(): boolean {
  const standalone = window.matchMedia("(display-mode: standalone)").matches;
  const iosStandalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return standalone || iosStandalone;
}

function isAppProductWorkflow(pathname: string): boolean {
  return (
    pathname === "/seller/listings" ||
    pathname.startsWith("/seller/listings/") ||
    pathname === "/seller/products" ||
    pathname.startsWith("/seller/products/")
  );
}

/**
 * Open the full Seller Centre outside the installed PWA.
 * Android intent URLs ask the OS to hand the HTTPS URL to the user's browser;
 * other platforms use a normal new tab/window.
 */
function openSellerCentreInBrowser(pathname: string): void {
  const destination = new URL(pathname || "/seller", window.location.origin);
  const isAndroid = /Android/i.test(navigator.userAgent);

  if (isAndroid) {
    const intentPath = `${destination.host}${destination.pathname}${destination.search}${destination.hash}`;
    window.location.href =
      `intent://${intentPath}#Intent;scheme=${destination.protocol.replace(":", "")};action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE;end`;
    return;
  }

  window.open(destination.toString(), "_blank", "noopener,noreferrer");
}

/**
 * The installed app keeps the high-frequency product workflows available.
 * Registration, onboarding and the wider Seller Centre remain browser-first.
 */
export function SellerBrowserGate({ children, renderPublicContent = false }: { children: ReactNode; renderPublicContent?: boolean }) {
  const [standalone, setStandalone] = useState<boolean | null>(null);
  const pathname = usePathname();

  useEffect(() => {
    setStandalone(isInstalledApp());
  }, []);

  if (standalone === null) {
    if (renderPublicContent) return children;
    return <div className="min-h-[55svh] bg-background" aria-label="Loading MaliHub" />;
  }

  if (!standalone || isAppProductWorkflow(pathname)) return children;

  return (
    <main className="flex min-h-[75svh] items-center justify-center bg-background px-4 py-12 text-foreground">
      <section className="w-full max-w-lg rounded-3xl border border-border bg-card p-6 text-center shadow-xl sm:p-8">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-primary/25 bg-primary/10 text-2xl font-bold text-primary">M</div>
        <p className="mt-5 text-xs font-semibold uppercase tracking-[0.18em] text-primary-300">MaliHub Seller Centre</p>
        <h1 className="mt-2 font-display text-2xl font-semibold tracking-tight sm:text-3xl">Your shop, wherever you work</h1>
        <p className="mx-auto mt-3 max-w-sm text-sm leading-6 text-muted-foreground">
          Add products, edit listings and upload photos right here in the app. For registration, verification and the full Seller Centre, continue in your phone&apos;s browser.
        </p>
        <Link href="/seller/listings" className="mt-6 inline-flex min-h-11 w-full items-center justify-center rounded-full bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground transition hover:bg-primary-400">
          Manage products in the app
        </Link>
        <button
          type="button"
          onClick={() => openSellerCentreInBrowser(pathname)}
          className="mt-3 inline-flex min-h-11 w-full items-center justify-center rounded-full border border-border px-5 py-3 text-sm font-semibold text-foreground transition hover:bg-muted"
        >
          Open full Seller Centre in browser
        </button>
        <Link href="/marketplace" className="mt-3 inline-flex min-h-10 items-center justify-center px-4 text-sm font-medium text-muted-foreground transition hover:text-foreground">
          Continue shopping
        </Link>
      </section>
    </main>
  );
}
