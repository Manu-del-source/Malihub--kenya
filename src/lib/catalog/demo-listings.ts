/** Reserved seed namespace used by the demo seeder. Never sell these listings. */
export function isDemoListing(slug: string | undefined): boolean {
  return /^seed[-\s]/i.test(slug ?? "");
}

/** Prisma counterpart of the reserved seed namespace. */
export const NON_DEMO_LISTING = {
  NOT: [
    { slug: { startsWith: "seed-", mode: "insensitive" as const } },
    { slug: { startsWith: "seed ", mode: "insensitive" as const } },
  ],
};
