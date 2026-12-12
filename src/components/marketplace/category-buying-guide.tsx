import Link from "next/link";
import { categoryBuyingGuides, comparisonAvailability } from "@/lib/seo/category-buying-guide";
import { formatKes, productDetailPath } from "@/utils";
import type { ProductWithRelations } from "@/types";

export function CategoryBuyingGuide({
  slug,
  products,
}: {
  slug: string;
  products: ProductWithRelations[];
}) {
  const guides = categoryBuyingGuides(slug, products);

  return guides.map((guide) => (
    <section key={guide.id} aria-labelledby={`category-buying-guide-${guide.id}`} className="mt-10 rounded-2xl border border-border bg-card p-4 sm:p-6">
      <h2 id={`category-buying-guide-${guide.id}`} className="font-display text-xl font-semibold sm:text-2xl">{guide.title}</h2>
      <p className="mt-2 text-sm leading-6 text-muted-foreground">{guide.introduction}</p>
      <ul className="mt-4 divide-y divide-border rounded-lg border border-border">
        {guide.items.map((product) => (
          <li key={product.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-3 py-3 text-sm">
            <Link href={productDetailPath(product.slug)} className="min-w-0 break-words font-medium text-primary hover:underline">
              {product.title}
            </Link>
            <span className="flex flex-col items-end gap-1 whitespace-nowrap">
              <span className="font-mono font-semibold text-foreground">{formatKes(product.priceCents)}</span>
              <span className="text-xs text-muted-foreground">{comparisonAvailability(product)}</span>
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-muted-foreground">Selected current MaliHub listings. Prices and listed availability may change; check the product page and confirm availability before ordering.</p>
      <h3 className="mt-5 text-base font-semibold">What to check before buying</h3>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-6 text-muted-foreground">
        {guide.checks.map((check) => <li key={check}>{check}</li>)}
      </ul>
    </section>
  ));
}
