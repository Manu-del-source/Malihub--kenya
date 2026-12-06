import type { Metadata } from "next";
import { Activity, Eye, Monitor, Smartphone, Tablet, Users } from "lucide-react";
import { Container } from "@/components/ui/container";
import { AdminStatCard } from "@/components/shell/admin/admin-stat-card";
import { requireAdministrator } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { AnalyticsAutoRefresh } from "@/components/shell/admin/analytics-auto-refresh";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Site analytics" };

function dateLabel(date: Date) {
  return new Intl.DateTimeFormat("en-KE", { weekday: "short", day: "numeric", month: "short" }).format(date);
}

export default async function AdminAnalyticsPage() {
  await requireAdministrator();
  const now = new Date();
  const since24h = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const since7d = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  const liveSince = new Date(now.getTime() - 5 * 60 * 1000);
  const recentWhere = { createdAt: { gte: since24h } };

  const [pageViews, visitors24h, liveVisitors, productViews, eventGroups, topPages, devices, recentEvents, trendEvents, searchEvents] = await Promise.all([
    prisma.siteAnalyticsEvent.count({ where: { ...recentWhere, eventName: "page_view" } }),
    prisma.siteAnalyticsEvent.findMany({ where: recentWhere, distinct: ["visitorHash"], select: { visitorHash: true } }),
    prisma.siteAnalyticsEvent.findMany({ where: { createdAt: { gte: liveSince } }, distinct: ["visitorHash"], select: { visitorHash: true } }),
    prisma.siteAnalyticsEvent.count({ where: { ...recentWhere, eventName: "product_view" } }),
    prisma.siteAnalyticsEvent.groupBy({ by: ["eventName"], where: { ...recentWhere, eventName: { not: "heartbeat" } }, _count: { _all: true }, orderBy: { _count: { eventName: "desc" } } }),
    prisma.siteAnalyticsEvent.groupBy({ by: ["pagePath"], where: { ...recentWhere, eventName: { in: ["page_view", "product_view"] } }, _count: { _all: true }, orderBy: { _count: { pagePath: "desc" } }, take: 8 }),
    prisma.siteAnalyticsEvent.groupBy({ by: ["deviceType"], where: { ...recentWhere, eventName: { in: ["page_view", "product_view"] } }, _count: { _all: true }, orderBy: { _count: { deviceType: "desc" } } }),
    prisma.siteAnalyticsEvent.findMany({ where: { ...recentWhere, eventName: { not: "heartbeat" } }, orderBy: { createdAt: "desc" }, take: 15, select: { eventName: true, pagePath: true, referrerHost: true, deviceType: true, createdAt: true } }),
    prisma.siteAnalyticsEvent.findMany({ where: { createdAt: { gte: since7d }, eventName: { in: ["page_view", "product_view"] } }, orderBy: { createdAt: "asc" }, take: 5000, select: { createdAt: true } }),
    prisma.siteAnalyticsEvent.findMany({ where: { ...recentWhere, eventName: "search" }, orderBy: { createdAt: "desc" }, take: 200, select: { eventData: true } }),
  ]);

  const trend = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(now);
    date.setHours(0, 0, 0, 0);
    date.setDate(date.getDate() - (6 - index));
    const next = new Date(date);
    next.setDate(next.getDate() + 1);
    const count = trendEvents.filter((event) => event.createdAt >= date && event.createdAt < next).length;
    return { label: dateLabel(date), count };
  });
  const maxTrend = Math.max(1, ...trend.map((day) => day.count));
  const deviceIcon = (name: string) => name === "mobile" ? Smartphone : name === "tablet" ? Tablet : Monitor;
  const searchCounts = new Map<string, number>();
  for (const event of searchEvents) {
    const data = event.eventData as { label?: unknown } | null;
    if (typeof data?.label === "string" && data.label.trim()) {
      const term = data.label.trim();
      searchCounts.set(term, (searchCounts.get(term) ?? 0) + 1);
    }
  }
  const popularSearches = [...searchCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);

  return (
    <Container className="flex flex-col gap-8 py-8">
      <AnalyticsAutoRefresh />
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">MaliHub insights</p>
          <h1 className="mt-1 font-display text-3xl font-medium">Site analytics</h1>
          <p className="mt-1 text-sm text-muted-foreground">Visitor activity from analytics opt-ins only. Rolling 24-hour metrics unless stated otherwise.</p>
        </div>
        <span className="inline-flex items-center gap-2 rounded-full border border-primary/25 bg-primary/10 px-3 py-1.5 text-xs text-primary"><Activity className="h-3.5 w-3.5" /> Updated just now</span>
      </header>

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Visitor metrics">
        <AdminStatCard label="Active in last 5 minutes" value={liveVisitors.length.toLocaleString()} icon={Activity} tone={liveVisitors.length ? "success" : "default"} hint="Unique anonymous browsers" />
        <AdminStatCard label="Visitors · last 24 hours" value={visitors24h.length.toLocaleString()} icon={Users} />
        <AdminStatCard label="Page views · last 24 hours" value={pageViews.toLocaleString()} icon={Eye} />
        <AdminStatCard label="Product views · last 24 hours" value={productViews.toLocaleString()} icon={Activity} />
      </section>

      <section className="glass rounded-2xl p-5">
        <h2 className="font-display text-lg font-medium">Traffic over the last 7 days</h2>
        <div className="mt-5 grid grid-cols-7 items-end gap-2">
          {trend.map((day) => (
            <div key={day.label} className="flex min-w-0 flex-col items-center gap-2">
              <span className="font-mono text-xs tabular-nums text-muted-foreground">{day.count}</span>
              <div className="flex h-32 w-full items-end rounded-lg bg-muted/50 p-1">
                <div className="w-full rounded-md bg-primary/80" style={{ height: Math.max(4, (day.count / maxTrend) * 100) + "%" }} />
              </div>
              <span className="text-[10px] text-muted-foreground">{day.label.split(",")[0]}</span>
            </div>
          ))}
        </div>
        <p className="mt-3 text-xs text-muted-foreground">Daily page and product views. Only visitors who accepted optional analytics are counted.</p>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="glass rounded-2xl p-5">
          <h2 className="font-display text-lg font-medium">Most visited pages</h2>
          <div className="mt-4 space-y-3">
            {topPages.length ? topPages.map((row) => (
              <div key={row.pagePath} className="flex items-center justify-between gap-3 border-b border-border/60 pb-2 last:border-0">
                <span className="min-w-0 truncate text-sm">{row.pagePath}</span>
                <span className="font-mono text-sm tabular-nums text-primary">{row._count._all}</span>
              </div>
            )) : <p className="text-sm text-muted-foreground">No page activity recorded yet.</p>}
          </div>
        </section>
        <section className="glass rounded-2xl p-5">
          <h2 className="font-display text-lg font-medium">Interactions · last 24 hours</h2>
          <div className="mt-4 space-y-3">
            {eventGroups.length ? eventGroups.map((row) => (
              <div key={row.eventName} className="flex items-center justify-between gap-3 border-b border-border/60 pb-2 last:border-0">
                <span className="text-sm capitalize">{row.eventName.replaceAll("_", " ")}</span>
                <span className="font-mono text-sm tabular-nums text-primary">{row._count._all}</span>
              </div>
            )) : <p className="text-sm text-muted-foreground">No interactions recorded yet.</p>}
          </div>
        </section>
        <section className="glass rounded-2xl p-5">
          <h2 className="font-display text-lg font-medium">Devices</h2>
          <div className="mt-4 space-y-3">
            {devices.length ? devices.map((row) => {
              const Icon = deviceIcon(row.deviceType);
              return <div key={row.deviceType} className="flex items-center justify-between gap-3"><span className="flex items-center gap-2 text-sm capitalize"><Icon className="h-4 w-4 text-primary" />{row.deviceType}</span><span className="font-mono text-sm tabular-nums">{row._count._all}</span></div>;
            }) : <p className="text-sm text-muted-foreground">No device data recorded yet.</p>}
          </div>
        </section>
        <section className="glass rounded-2xl p-5">
          <h2 className="font-display text-lg font-medium">Recent activity</h2>
          <div className="mt-4 space-y-3">
            {recentEvents.length ? recentEvents.map((event) => (
              <div key={event.createdAt.toISOString() + event.pagePath + event.eventName} className="flex items-start justify-between gap-3 border-b border-border/60 pb-2 last:border-0">
                <div className="min-w-0">
                  <p className="text-sm capitalize">{event.eventName.replaceAll("_", " ")}</p>
                  <p className="truncate text-xs text-muted-foreground">{event.pagePath}{event.referrerHost ? " · from " + event.referrerHost : ""}</p>
                </div>
                <time className="shrink-0 text-[11px] text-muted-foreground">{new Intl.DateTimeFormat("en-KE", { hour: "2-digit", minute: "2-digit" }).format(event.createdAt)}</time>
              </div>
            )) : <p className="text-sm text-muted-foreground">Waiting for the first analytics opt-in.</p>}
          </div>
        </section>
      </div>
      <p className="text-xs leading-5 text-muted-foreground">Privacy: this dashboard uses a temporary anonymous browser identifier, stores a one-way hash, and does not store visitor IP addresses, names, emails, or account IDs. Visitors who reject optional analytics are not tracked here.</p>
    </Container>
  );
}
