export function storefrontSlug(businessName: string, id: string): string {
  const name = businessName.normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60).replace(/-+$/g, "");
  return `${name || "shop"}--${id}`;
}

