import type { Metadata } from "next";
import { Bell } from "lucide-react";
import { Container } from "@/components/ui/container";
import { EmptyState } from "@/components/shared/empty-state";
import { requireUser } from "@/lib/auth";
import { withAccountRls } from "@/lib/account-rls";
import { NOTIFICATION_VIEW_SELECT, toNotificationView } from "@/lib/notifications/notification-view";
import { NotificationCenterList } from "@/components/notifications/notification-center-list";
import { MarkAllReadButton } from "@/components/notifications/mark-all-read-button";
import { NOTIFICATION_GROUPS, isGroupKey } from "@/lib/notifications/groups";

/**
 * Rendered per request — never prerendered: this route reads the session.
 *
 * Required because reading a Neon Auth session does not necessarily touch a
 * cookie (an unconfigured environment short-circuits first), so Next.js would
 * otherwise prerender this page as a static redirect to /login. The full
 * reasoning is in the layout banners and docs/auth/ARCHITECTURE.md §6.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Notifications" };

export default async function NotificationsPage({
  searchParams,
}: {
  searchParams: Promise<{ group?: string }>;
}) {
  const { user } = await requireUser();
  const { group } = await searchParams;
  const active = isGroupKey(group) ? NOTIFICATION_GROUPS[group] : null;

  const notifications = await withAccountRls(user.id, (tx) => tx.notification.findMany({
    where: { userId: user.id, ...(active ? { type: { in: [...active.types] } } : {}) },
    orderBy: { createdAt: "desc" },
    take: 50,
    select: NOTIFICATION_VIEW_SELECT,
  }));

  const hasUnread = notifications.some((n: (typeof notifications)[number]) => !n.isRead);

  return (
    <Container className="max-w-2xl py-12">
      <div className="mb-8 flex items-center justify-between">
        <h1 className="font-display text-3xl font-medium">{active?.label ?? "Notifications"}</h1>
        {hasUnread && <MarkAllReadButton />}
      </div>

      {notifications.length === 0 ? (
        <EmptyState
          icon={Bell}
          title="No notifications yet"
          description="Messages, favorites, orders, and reviews will show up here."
        />
      ) : (
        <NotificationCenterList notifications={notifications.map(toNotificationView)} />
      )}
    </Container>
  );
}
