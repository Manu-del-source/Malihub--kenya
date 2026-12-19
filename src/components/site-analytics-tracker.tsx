"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { readConsent } from "@/lib/cookie-consent";
import { analyticsPageGroup } from "@/lib/analytics-privacy";

const VISITOR_KEY = "mh_analytics_visitor";

function getVisitorId(): string {
  try {
    let id = window.sessionStorage.getItem(VISITOR_KEY);
    if (!id) {
      id = window.crypto.randomUUID();
      window.sessionStorage.setItem(VISITOR_KEY, id);
    }
    return id;
  } catch {
    return window.crypto.randomUUID();
  }
}

function sendEvent(eventName: string) {
  if (readConsent() !== "all") return;
  const pagePath = analyticsPageGroup(window.location.pathname);
  if (!pagePath) return;
  void fetch("/api/analytics/collect", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "same-origin",
    keepalive: true,
    body: JSON.stringify({
      visitorId: getVisitorId(),
      eventName,
      pagePath,
    }),
  }).catch(() => undefined);
}

export function SiteAnalyticsTracker() {
  const pathname = usePathname();

  useEffect(() => {
    if (!pathname || readConsent() !== "all") return;
    sendEvent(analyticsPageGroup(pathname) === "/products" ? "product_view" : "page_view");
  }, [pathname]);

  useEffect(() => {
    const onConsentChange = () => {
      if (readConsent() === "all") sendEvent(analyticsPageGroup(window.location.pathname) === "/products" ? "product_view" : "page_view");
      else { try { window.sessionStorage.removeItem(VISITOR_KEY); } catch { /* storage unavailable */ } }
    };
    const onSearchSubmit = (event: Event) => {
      const form = event.target;
      if (!(form instanceof HTMLFormElement) || form.dataset.analyticsEvent !== "search") return;
      const input = form.querySelector<HTMLInputElement>('input[name="q"]');
      if (input?.value.trim()) sendEvent("search");
    };
    const onTrackedInteraction = (event: Event) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const element = target.closest<HTMLElement>("[data-analytics-event]");
      const name = element?.dataset.analyticsEvent;
      if (!name || !["add_to_cart", "checkout_started", "interaction"].includes(name)) return;
      sendEvent(name);
    };
    window.addEventListener("malihub:cookie-consent", onConsentChange);
    document.addEventListener("click", onTrackedInteraction, true);
    document.addEventListener("submit", onSearchSubmit, true);
    const heartbeat = window.setInterval(() => sendEvent("heartbeat"), 60_000);
    return () => {
      window.removeEventListener("malihub:cookie-consent", onConsentChange);
      document.removeEventListener("click", onTrackedInteraction, true);
      document.removeEventListener("submit", onSearchSubmit, true);
      window.clearInterval(heartbeat);
    };
  }, []);

  return null;
}
