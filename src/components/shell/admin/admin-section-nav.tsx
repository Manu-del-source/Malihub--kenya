"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Users,
  Store,
  Tags,
  ShoppingCart,
  FolderTree,
  ScrollText,
  Boxes,
  Handshake,
  BarChart3,
  Wallet,
  Activity,
  Sparkles,
  Headset,
  Bell,
} from "lucide-react";
import { cn } from "@/utils";

/**
 * Admin section navigation.
 *
 * Presentation only — hiding a tab grants nothing. Every destination below
 * re-checks `requireAdministrator()` server-side on every request, and every
 * mutation re-checks `requireAdministratorAction()`.
 *
 * Grid items wrap within the available width on phones and desktops.
 */
const ADMIN_SECTIONS = [
  { label: "Overview", href: "/admin", icon: LayoutDashboard },
  { label: "Users", href: "/admin/users", icon: Users },
  { label: "Sellers", href: "/admin/sellers", icon: Store },
  { label: "Listings", href: "/admin/listings", icon: Tags },
  { label: "Orders", href: "/admin/orders", icon: ShoppingCart },
  { label: "Revenue", href: "/admin/reports", icon: BarChart3 },
  { label: "Settlements", href: "/admin/settlements", icon: Wallet },
  { label: "Analytics", href: "/admin/analytics", icon: Activity },
  { label: "Seasonal mode", href: "/admin/seasonal-mode", icon: Sparkles },
  { label: "Dropshipping", href: "/admin/dropshipping", icon: Boxes },
  { label: "Private sourcing", href: "/admin/private-sourcing", icon: Store },
  { label: "Supplier enquiries", href: "/admin/supplier-enquiries", icon: Handshake },
  { label: "Categories", href: "/admin/categories", icon: FolderTree },
  { label: "Support", href: "/admin/support", icon: Headset },
  { label: "Alerts", href: "/admin/alerts", icon: Bell },
  { label: "Audit", href: "/admin/audit", icon: ScrollText },
];

export function AdminSectionNav() {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Admin sections"
      className="grid min-w-0 grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5"
    >
      {ADMIN_SECTIONS.map(({ label, href, icon: Icon }) => {
        const active =
          href === "/admin" ? pathname === "/admin" : pathname === href || pathname.startsWith(`${href}/`);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex min-h-11 min-w-0 items-center gap-2 rounded-xl border px-2.5 py-2 text-xs sm:px-3 sm:text-sm transition-colors",
              active
                ? "border-primary/40 bg-primary/10 text-foreground"
                : "border-border text-muted-foreground hover:border-primary/40 hover:text-foreground"
            )}
          >
            <Icon className="h-4 w-4 shrink-0" aria-hidden />
            <span className="min-w-0 break-words">{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
