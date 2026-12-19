import Link from "next/link";
import {
  Armchair,
  CookingPot,
  Footprints,
  Headphones,
  Package,
  Shirt,
  Smartphone,
} from "lucide-react";

export type LiveCategory = { name: string; slug: string; count: number };

const CATEGORY_ICONS = {
  electronics: Headphones,
  phones: Smartphone,
  fashion: Shirt,
  "shoes-footwear": Footprints,
  furniture: Armchair,
  "home-appliances": CookingPot,
} as const;

const FALLBACK_CATEGORIES: LiveCategory[] = [
  { name: "Furniture", slug: "furniture", count: 0 },
  { name: "Electronics", slug: "electronics", count: 0 },
  { name: "Fashion", slug: "fashion", count: 0 },
  { name: "Home Appliances", slug: "home-appliances", count: 0 },
  { name: "Phones", slug: "phones", count: 0 },
  { name: "Shoes & Footwear", slug: "shoes-footwear", count: 0 },
];

export function CategoryBrowser({
  activeCategories, selected, query,
}: {
  activeCategories: LiveCategory[];
  selected?: string;
  query: string;
}) {
  const categories = activeCategories.length ? activeCategories : FALLBACK_CATEGORIES;
  return (
    <nav aria-label="Departments" className="min-w-0 self-start rounded-lg border border-border bg-card p-1 lg:p-2">
      <h2 className="px-2 py-2 text-xs font-semibold sm:text-sm">Departments</h2>
      {[{ slug: "", name: "All products", count: 0 }, ...categories].map(({ slug, name, count }) => {
        const params = new URLSearchParams(query);
        if (slug) params.set("category", slug);
        else params.delete("category");
        const active = slug === (selected ?? "");
        const Icon = CATEGORY_ICONS[slug as keyof typeof CATEGORY_ICONS] ?? Package;
        return (
          <Link key={slug} scroll={false} href={params.size ? `/marketplace?${params}` : "/marketplace"}
            aria-current={active ? "page" : undefined}
            className={`flex min-h-12 flex-col items-center justify-center gap-1 rounded-lg px-1 py-2 text-center text-xs sm:flex-row sm:justify-start sm:gap-3 sm:px-3 sm:text-left sm:text-sm ${active ? "bg-primary/15 font-semibold text-foreground" : "text-muted-foreground hover:bg-muted"}`}>
            <Icon aria-hidden className="h-4 w-4 shrink-0" />
            <span className="min-w-0 break-words">{name}</span>
            {count > 0 && <span className="rounded-full bg-muted px-2 py-0.5 text-xs tabular-nums text-muted-foreground sm:ml-auto">{count}</span>}
          </Link>
        );
      })}
    </nav>
  );
}
