import Link from "next/link";
import { Suspense } from "react";
import { PackageSearch, Search, Store, Truck, SlidersHorizontal } from "lucide-react";
import { SearchFiltersSidebar } from "@/components/marketplace/search-filters-sidebar";
import { SearchResultsGrid } from "@/components/marketplace/search-results-grid";
import { SortDropdownWrapper } from "@/components/marketplace/sort-dropdown-wrapper";
import { searchParamsSchema } from "@/lib/validations/listing";
import { searchListings } from "@/services/search-service";
import { toListingCardData } from "@/lib/mappers";
import { DEFAULT_CATEGORIES } from "@/lib/constants";
import { getActiveCategoriesWithCounts, getActiveCategoryOptions } from "@/services/category-service";
import { MarketplaceBackButton } from "@/components/marketplace/marketplace-back-button";
import { CategoryBrowser } from "@/components/marketplace/category-browser";

/**
 * Shared marketplace browser: database-backed catalogue with search,
 * category links, filters, sorting and cursor pagination.
 */
export async function MarketplaceBrowser({
  rawParams,
  heading,
  compact = false,
  categoryLanding = false,
  featuredCarousel = false,
}: {
  rawParams: Record<string, string | string[] | undefined>;
  heading?: string;
  compact?: boolean;
  categoryLanding?: boolean;
  featuredCarousel?: boolean;
}) {
  const flatParams = Object.fromEntries(
    Object.entries(rawParams).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v])
  );

  const parsed = searchParamsSchema.safeParse(flatParams);
  const params = parsed.success ? parsed.data : { sort: "newest" as const };
  let catalogUnavailable = false;
  let result: Awaited<ReturnType<typeof searchListings>>;
  try {
    result = await searchListings(params);
  } catch (error) {
    if (!compact) throw error;
    catalogUnavailable = true;
    const code = error && typeof error === "object" && "code" in error
      ? String((error as { code?: unknown }).code ?? "unknown")
      : "unknown";
    console.error("Homepage catalogue query failed; rendering the page without listings.", { code });
    result = { items: [], nextCursor: null, hasMore: false };
  }
  const initialItems = result.items.map((item) => toListingCardData(item));
  const clientParamsString = new URLSearchParams(
    Object.entries(flatParams).filter(([k, v]) => !!v && k !== "cursor") as [string, string][]
  ).toString();
  const [liveCategories, categoryOptions] = await Promise.all([
    getActiveCategoriesWithCounts(categoryLanding ? Number.MAX_SAFE_INTEGER : 12),
    getActiveCategoryOptions(),
  ]);
  const chipCategories = liveCategories.length > 0
    ? liveCategories.map((c) => ({ name: c.name, slug: c.slug }))
    : DEFAULT_CATEGORIES;
  const activeCategory = flatParams.category;
  const hasActiveFilters = ["q", "category", "county", "town", "brand", "condition", "minPrice", "maxPrice", "sort"].some((key) => Boolean(flatParams[key]));
  const showCategoryLanding = categoryLanding && !hasActiveFilters;

  const selectedIndex = categoryOptions.findIndex((option) => option.slug === activeCategory);
  const subcategories = [];
  if (selectedIndex >= 0) {
    const depth = categoryOptions[selectedIndex]!.depth;
    for (const option of categoryOptions.slice(selectedIndex + 1)) {
      if (option.depth <= depth) break;
      if (option.depth === depth + 1) subcategories.push(option);
    }
  }

  return (
    <div className="mx-auto max-w-[1440px] min-w-0 text-foreground">
      {!compact && <MarketplaceBackButton />}
      {!compact && <section className="mb-3 overflow-hidden rounded-xl border border-foreground/10 bg-card shadow-2xl shadow-black/20 sm:mb-6 sm:rounded-2xl">
        {categoryLanding ? (
          <div className="px-3 pt-2 sm:px-4 sm:pt-3">
            <h1 className="font-display text-sm font-semibold tracking-tight text-foreground sm:text-base">
              Browse categories
            </h1>
          </div>
        ) : (
          <div className="bg-[radial-gradient(ellipse_at_top_right,rgba(201,151,70,0.16),transparent_55%),linear-gradient(135deg,hsl(var(--card)),hsl(var(--background)))] px-3 py-2.5 sm:px-5 sm:py-4">
            <div className="mb-1 hidden items-center gap-2 rounded-full sm:inline-flex border border-amber-400/30 bg-amber-400/10 px-2.5 py-1 text-[11px] font-semibold text-amber-300 sm:mb-1.5 sm:px-3 sm:text-xs">
              <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
              MaliHub Marketplace
            </div>
            <h1 className="max-w-2xl break-words [overflow-wrap:anywhere] font-display text-base font-semibold tracking-tight text-foreground sm:text-xl">
              {heading ?? (flatParams.q ? `Results for “${flatParams.q}”` : "Find your next great deal")}
            </h1>
            <p className="mt-1 hidden max-w-xl text-sm leading-5 text-muted-foreground sm:block">
              Discover products from sellers across Kenya. Compare prices and shop with confidence.
            </p>
          </div>
        )}
        <form action="/marketplace" method="get" role="search" data-analytics-event="search" className={categoryLanding ? "bg-card px-3 pb-2 pt-1.5 sm:px-4 sm:pb-3" : "border-t border-foreground/10 bg-card px-3 py-2 sm:px-5 sm:py-3"}>
          <div className="flex gap-2">
            <label className="relative min-w-0 flex-1">
              <span className="sr-only">Search products</span>
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <input
                type="search"
                name="q"
                defaultValue={typeof flatParams.q === "string" ? flatParams.q : ""}
                placeholder="Search products, brands and more..."
                className="h-11 w-full rounded-lg border border-foreground/10 bg-background pl-10 pr-3 text-sm text-foreground placeholder:text-muted-foreground outline-none transition focus:border-amber-400 focus:ring-2 focus:ring-amber-400/15 sm:h-12 sm:rounded-xl sm:pl-11 sm:pr-4"
              />
            </label>
            <button type="submit" className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-lg bg-amber-400 px-3.5 text-sm font-semibold text-primary-foreground transition hover:brightness-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:h-12 sm:rounded-xl sm:px-6">
              <Search className="h-4 w-4" aria-hidden />
              <span className="hidden sm:inline">Search</span>
            </button>
          </div>
        </form>
      </section>}

      <div className={categoryLanding ? "grid min-w-0 grid-cols-1 items-start gap-2 lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-4 max-lg:[&>nav]:flex max-lg:[&>nav]:items-center max-lg:[&>nav]:gap-1 max-lg:[&>nav]:overflow-x-auto max-lg:[&>nav>h2]:sr-only max-lg:[&>nav>a]:min-h-11 max-lg:[&>nav>a]:shrink-0 max-lg:[&>nav>a]:flex-row max-lg:[&>nav>a]:gap-2 max-lg:[&>nav>a]:whitespace-nowrap max-lg:[&>nav>a]:px-3 max-lg:[&>nav>a]:py-2" : undefined}>
        {categoryLanding && <CategoryBrowser activeCategories={liveCategories} selected={activeCategory} query={clientParamsString} />}
        <div className={categoryLanding ? "min-w-0 max-lg:[&_.grid.grid-cols-2]:grid-cols-2" : "min-w-0"}>
      {categoryLanding && subcategories.length > 0 && (
        <nav aria-label="Subcategories" className="flex flex-wrap gap-2">
          {subcategories.map((option) => {
            const query = new URLSearchParams(clientParamsString);
            query.set("category", option.slug);
            return <Link key={option.slug} scroll={false} href={`/marketplace?${query}`} className="rounded-lg border border-border bg-card px-3 py-2 text-sm hover:border-primary">{option.name}</Link>;
          })}
        </nav>
      )}

      {!categoryLanding && !compact && <nav aria-label="Browse categories" className="mb-3 sm:mb-5">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-foreground">Categories</h2>
          <span className="hidden text-xs text-muted-foreground sm:inline">Shop by category</span>
        </div>
        <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {chipCategories.slice(0, 10).map((category) => {
            const selected = activeCategory === category.slug;
            return (
              <Link
                key={category.slug}
                href={selected ? "/marketplace" : `/marketplace?category=${encodeURIComponent(category.slug)}`}
                aria-current={selected ? "page" : undefined}
                className={`shrink-0 rounded-full border px-3 py-2 text-xs font-medium transition sm:px-4 sm:py-2.5 sm:text-sm ${selected ? "border-amber-400 bg-amber-400 text-primary-foreground" : "border-foreground/10 bg-card text-foreground/80 hover:border-amber-400/50 hover:bg-amber-400/5"}`}
              >
                {category.name}{"count" in category && typeof (category as { count?: unknown }).count === "number" ? ` (${(category as { count: number }).count})` : ""}
              </Link>
            );
          })}
        </div>
      </nav>}

      <div className="mb-2 mt-2 flex flex-wrap items-end justify-between gap-3 border-b border-foreground/10 pb-2 sm:mb-4 sm:pb-3">
        <div className="min-w-0">
          <h2 id={compact ? "latest-listings-heading" : undefined} className="font-display text-lg font-semibold tracking-tight sm:text-2xl">
            {(compact ? heading : undefined) ?? (flatParams.q ? "Search results" : activeCategory ? categoryOptions.find((option) => option.slug === activeCategory)?.name ?? "Explore this category" : "Browse all listings")}
          </h2>
          <p className="mt-1 text-xs text-muted-foreground sm:text-sm">
            {result.items.length > 0 ? "Fresh finds from sellers around Kenya" : "No listings found for these filters"}
          </p>
        </div>
        <div className="hidden items-center gap-2 text-xs text-muted-foreground xl:flex">
          <PackageSearch className="h-4 w-4" aria-hidden />
          Filter by location, condition and price
        </div>
      </div>

      <div className={categoryLanding ? "flex min-w-0 flex-col gap-3" : "flex min-w-0 flex-col gap-4 lg:flex-row lg:gap-7"}>
        {!compact && <div className={categoryLanding ? "" : "lg:hidden"}>
          <details className="group rounded-xl border border-foreground/10 bg-card">
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 px-3 py-2.5 text-sm font-medium text-foreground [&::-webkit-details-marker]:hidden">
              <span className="inline-flex items-center gap-2"><SlidersHorizontal className="h-4 w-4 text-primary" aria-hidden /> Filters &amp; refine</span>
              <span className="text-xs text-muted-foreground group-open:hidden">Tap to open</span>
              <span className="hidden text-xs text-muted-foreground group-open:inline">Tap to close</span>
            </summary>
            <div className="border-t border-foreground/10 p-2">
              <Suspense fallback={null}><SearchFiltersSidebar categories={categoryOptions} /></Suspense>
            </div>
          </details>
        </div>}
        {!compact && !categoryLanding && <aside className="hidden lg:block lg:w-64 lg:shrink-0 lg:self-start">
          <Suspense fallback={null}><SearchFiltersSidebar /></Suspense>
        </aside>}
        <div className="min-w-0 flex-1">
          {(!compact || result.items.length > 0) && (
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 sm:mb-4">
              <p className="text-xs text-muted-foreground sm:text-sm">
                <span className="font-semibold text-foreground">{result.items.length}</span> listings on this page
              </p>
              <Suspense fallback={null}><SortDropdownWrapper currentSort={params.sort} /></Suspense>
            </div>
          )}
          <SearchResultsGrid key={clientParamsString}
            searchParamsString={clientParamsString}
            initialItems={initialItems}
            initialNextCursor={result.nextCursor}
            initialHasMore={result.hasMore}
            featuredCarousel={featuredCarousel}
            emptyTitle={catalogUnavailable ? "Listings are temporarily unavailable" : compact ? "New listings are on the way" : undefined}
            emptyDescription={catalogUnavailable ? "The marketplace catalogue could not be reached just now. Please refresh in a moment." : compact ? "Check back soon for fresh finds from sellers across Kenya, or explore a category to get started." : undefined}
          />
        </div>
      </div>

      {!compact && !showCategoryLanding && <div className="mt-8 hidden grid-cols-3 gap-3 rounded-2xl border border-foreground/10 bg-card p-4 lg:grid lg:p-5 lg:mt-10">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-400/10 text-amber-300"><Store className="h-5 w-5" aria-hidden /></div>
          <div><p className="text-sm font-semibold text-foreground">Seller information</p><p className="text-xs text-muted-foreground">Review the details on each listing</p></div>
        </div>
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"><Truck className="h-5 w-5" aria-hidden /></div>
          <div><p className="text-sm font-semibold text-foreground">Shop across Kenya</p><p className="text-xs text-muted-foreground">Browse listings by county</p></div>
        </div>
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"><PackageSearch className="h-5 w-5" aria-hidden /></div>
          <div><p className="text-sm font-semibold text-foreground">Compare listings</p><p className="text-xs text-muted-foreground">Check prices and product condition</p></div>
        </div>
      </div>}
        </div>
      </div>
    </div>
  );
}