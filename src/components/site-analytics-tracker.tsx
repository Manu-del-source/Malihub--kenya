"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { readConsent } from "@/lib/cookie-consent";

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

function sendEvent(eventName: string, data?: { label?: string }) {
  if (readConsent() !== "all") return;
  void fetch("/api/analytics/collect", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "same-origin",
    keepalive: true,
    body: JSON.stringify({
      visitorId: getVisitorId(),
      eventName,
      pagePath: (window.location.pathname + window.location.search).slice(0, 300),
      referrer: document.referrer,
      data,
    }),
  }).catch(() => undefined);
}

export function SiteAnalyticsTracker() {
  const pathname = usePathname();

  useEffect(() => {
    if (!pathname || pathname.startsWith("/admin") || readConsent() !== "all") return;
    sendEvent(new RegExp("^/(?:product|products|listing|listings)/").test(pathname) ? "product_view" : "page_view");
  }, [pathname]);

  useEffect(() => {
    const onConsentChange = () => {
      if (readConsent() === "all" && !window.location.pathname.startsWith("/admin")) sendEvent("page_view");
    };
    const onSearchSubmit = (event: Event) => {
      const form = event.target;
      if (!(form instanceof HTMLFormElement) || form.dataset.analyticsEvent !== "search") return;
      const input = form.querySelector<HTMLInputElement>('input[name="q"]');
      const query = input?.value.trim().slice(0, 80);
      if (query) sendEvent("search", { label: query });
    };
    const onTrackedInteraction = (event: Event) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const element = target.closest<HTMLElement>("[data-analytics-event]");
      const name = element?.dataset.analyticsEvent;
      if (!name || !["add_to_cart", "checkout_started", "interaction"].includes(name)) return;
      const label = element.dataset.analyticsLabel;
      sendEvent(name, label ? { label } : undefined);
    };
    window.addEventListener("malihub:cookie-consent", onConsentChange);
    document.addEventListener("click", onTrackedInteraction, true);
    document.addEventListener("submit", onSearchSubmit, true);
    const heartbeat = window.setInterval(() => { if (!window.location.pathname.startsWith("/admin")) sendEvent("heartbeat"); }, 60_000);
    return () => {
      window.removeEventListener("malihub:cookie-consent", onConsentChange);
      document.removeEventListener("click", onTrackedInteraction, true);
      document.removeEventListener("submit", onSearchSubmit, true);
      window.clearInterval(heartbeat);
    };
  }, []);

  return null;
}
