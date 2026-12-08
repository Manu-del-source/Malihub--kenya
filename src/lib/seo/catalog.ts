/** Filter/sort/search URLs remain usable but should not compete with landing pages. */
export function hasCatalogFilters(params: Record<string, string | string[] | undefined>): boolean {
  return ["q", "category", "county", "town", "brand", "condition", "minPrice", "maxPrice", "sort", "cursor"]
    .some((key) => {
      const value = params[key];
      return Array.isArray(value) ? value.some(Boolean) : Boolean(value);
    });
}

/** Include populated leaf categories and their active ancestors, not empty branches. */
export function populatedCategorySlugs(
  categories: { id: string; slug: string; parentId: string | null }[],
  productCategoryIds: string[],
): string[] {
  const byId = new Map(categories.map((category) => [category.id, category]));
  const included = new Set<string>();
  for (const id of productCategoryIds) {
    let category = byId.get(id);
    while (category && !included.has(category.id)) {
      included.add(category.id);
      category = category.parentId ? byId.get(category.parentId) : undefined;
    }
  }
  return categories.filter(({ id }) => included.has(id)).map(({ slug }) => slug);
}
