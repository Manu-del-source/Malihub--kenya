import Link from "next/link";
import { comparisonListings } from "@/lib/seo/category-buying-guide";
import { formatKes, productDetailPath } from "@/utils";
import type { ProductWithRelations } from "@/types";

export function CategoryBuyingGuide({
  slug,
  products,
}: {
  slug: string;
  products: ProductWithRelations[];
}) {
  const listings = comparisonListings(slug, products);
  if (!listings.length) return null;
  const isFreezer = slug === "home-appliances";
  const title = isFreezer ? "Compare freezer prices in Kenya" : "Compare drill machine prices in Kenya";

  return (
    <section aria-labelledby="category-buying-guide" className="mt-10 rounded-2xl border border-border bg-card p-4 sm:p-6">
      <h2 id="category-buying-guide" className="font-display text-xl font-semibold sm:text-2xl">{title}</h2>
      <p className="mt-2 text-sm leading-6 text-muted-foreground">
        {isFreezer
          ? "Compare deep chest freezers by model and listed price. A smaller freezer may suit a home with limited space, while a larger capacity can be useful for bulk food storage or a business."
          : "Compare cordless drills and drill kits by model and listed price. Consider the materials you plan to drill, how often you will use the tool, and the accessories included with each kit."}
      </p>
      <ul className="mt-4 divide-y divide-border rounded-lg border border-border">
        {listings.map((product) => (
          <li key={product.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-3 py-3 text-sm">
            <Link href={productDetailPath(product.slug)} className="min-w-0 break-words font-medium text-primary hover:underline">
              {product.title}
            </Link>
            <span className="whitespace-nowrap font-mono font-semibold text-foreground">{formatKes(product.priceCents)}</span>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-muted-foreground">Selected current MaliHub listings. Prices and availability may change; check the product page before ordering.</p>
      <h3 className="mt-5 text-base font-semibold">{isFreezer ? "What to check before buying a freezer" : "What to check before buying a drill"}</h3>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-6 text-muted-foreground">
        {isFreezer ? <>
          <li>Capacity in litres, external dimensions and space for the lid to open.</li>
          <li>Energy consumption, temperature controls and the defrost method described for the model.</li>
          <li>Warranty terms, included accessories and the seller&apos;s delivery arrangements.</li>
        </> : <>
          <li>Battery capacity, charging time and whether batteries and a charger are included.</li>
          <li>Chuck size, drill bits, speed settings and suitability for the intended material.</li>
          <li>Warranty terms, replacement batteries and the seller&apos;s delivery arrangements.</li>
        </>}
      </ul>
    </section>
  );
}
