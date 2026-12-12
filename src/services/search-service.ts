import "server-only";
import { NON_DEMO_LISTING } from "@/lib/catalog/demo-listings";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type { SearchParamsInput } from "@/lib/validations/listing";
import type { ProductWithRelations, PaginatedResult } from "@/types";
import { PUBLIC_PRODUCT_SELECT, toPublicProduct } from "@/lib/catalog/public-product";
import { sanitizeSlug } from "@/utils";

const SORT_COLUMNS = {
  newest: { column: "created_at", direction: "DESC" as const },
  price_asc: { column: "price_cents", direction: "ASC" as const },
  price_desc: { column: "price_cents", direction: "DESC" as const },
  most_viewed: { column: "view_count", direction: "DESC" as const },
};

type Cursor = { value: string; id: string };

function isTransientDatabaseReadError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const candidate = error as { code?: unknown; message?: unknown };
  const code = typeof candidate.code === "string" ? candidate.code : "";
  const message = typeof candidate.message === "string" ? candidate.message : "";
  return ["P1001", "P1002", "P1017", "P2024"].includes(code) ||
    /server has closed the connection|connection reset|socket hang up|connection timed out/i.test(message);
}

async function withTransientReadRetry<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    if (!isTransientDatabaseReadError(error)) throw error;
    const code = (error as { code?: string }).code ?? "connection_error";
    console.warn("Transient marketplace database read failure; retrying once.", { code });
    await new Promise((resolve) => setTimeout(resolve, 200));
    return operation();
  }
}

function encodeCursor(value: string | number, id: string): string {
  return Buffer.from(JSON.stringify({ value: String(value), id })).toString("base64url");
}

function decodeCursor(cursor: string): Cursor | null {
  try {
    const parsed = JSON.parse(Buffer.from(cursor, "base64url").toString("utf-8"));
    if (typeof parsed.value === "string" && typeof parsed.id === "string") return parsed;
    return null;
  } catch {
    return null;
  }
}

/**
 * Two-step search: (1) a raw SQL query does full-text matching, filtering,
 * sorting, and seek-based pagination against the tsvector column Prisma
 * can't model natively, returning just ordered IDs; (2) a normal typed
 * Prisma query hydrates those IDs with the full relation shape the UI
 * needs. Keeps the tsvector/cursor complexity contained to one function
 * while everything downstream stays fully typed.
 */
export async function searchListings(
  params: SearchParamsInput,
  pageSize = 24
): Promise<PaginatedResult<ProductWithRelations>> {
  const sortConfig = SORT_COLUMNS[params.sort];
  const cursor = params.cursor ? decodeCursor(params.cursor) : null;

  const conditions: Prisma.Sql[] = [
    Prisma.sql`p.status = 'ACTIVE'`,
    Prisma.sql`p.slug !~* '^seed[-[:space:]]'`,
    Prisma.sql`c.is_active = TRUE`,
    Prisma.sql`c.slug NOT IN ('vehicles', 'property')`,
    Prisma.sql`(EXISTS (SELECT 1 FROM sellers s WHERE s.id = p.seller_id AND s.verification_status = 'VERIFIED') OR EXISTS (SELECT 1 FROM users u WHERE u.id = p.owner_id AND u.role IN ('ADMIN', 'SUPER_ADMIN')))`,
  ];

  if (params.q?.trim()) {
    conditions.push(
      Prisma.sql`p.search_vector @@ websearch_to_tsquery('english', ${params.q.trim()})`
    );
  }
  if (params.category) {
    // A parent category page includes products assigned to any active
    // descendant category. Keep the slug parameterized; never interpolate
    // user-controlled category input into raw SQL.
    conditions.push(Prisma.sql`c.id IN (
      WITH RECURSIVE category_tree(id) AS (
        SELECT id
        FROM categories
        WHERE slug = ${params.category} AND is_active = TRUE

        UNION

        SELECT child.id
        FROM categories child
        INNER JOIN category_tree parent ON child.parent_id = parent.id
        WHERE child.is_active = TRUE
      )
      SELECT id FROM category_tree
    )`);
  }
  if (params.county) {
    conditions.push(Prisma.sql`p.county = ${params.county}`);
  }
  if (params.town) {
    conditions.push(Prisma.sql`p.sub_county ILIKE ${`%${params.town}%`}`);
  }
  if (params.brand) {
    conditions.push(Prisma.sql`p.brand ILIKE ${`%${params.brand}%`}`);
  }
  if (params.condition) {
    conditions.push(Prisma.sql`p.condition = ${params.condition}`);
  }
  if (params.minPrice !== undefined) {
    conditions.push(Prisma.sql`p.price_cents >= ${params.minPrice}`);
  }
  if (params.maxPrice !== undefined) {
    conditions.push(Prisma.sql`p.price_cents <= ${params.maxPrice}`);
  }

  const sortColumnSql = Prisma.raw(`p.${sortConfig.column}`);
  const idColumnSql = Prisma.raw("p.id");

  if (cursor) {
    const op = sortConfig.direction === "DESC" ? Prisma.raw("<") : Prisma.raw(">");
    const cursorValueSql =
      sortConfig.column === "price_cents" || sortConfig.column === "view_count"
        ? Prisma.sql`${Number(cursor.value)}`
        : Prisma.sql`${cursor.value}::timestamp`;
    conditions.push(
      Prisma.sql`(${sortColumnSql}, ${idColumnSql}) ${op} (${cursorValueSql}, ${cursor.id}::uuid)`
    );
  }

  const whereSql = Prisma.join(conditions, " AND ");
  const orderDirection = Prisma.raw(sortConfig.direction);

  const rows = await withTransientReadRetry(() =>
    prisma.$queryRaw<{ id: string; sort_value: string }[]>(Prisma.sql`
      SELECT p.id, ${sortColumnSql}::text AS sort_value
      FROM products p
      JOIN categories c ON c.id = p.category_id
      WHERE ${whereSql}
      ORDER BY ${sortColumnSql} ${orderDirection}, p.id ASC
      LIMIT ${pageSize + 1}
    `)
  );

  const hasMore = rows.length > pageSize;
  const pageRows = hasMore ? rows.slice(0, pageSize) : rows;
  const ids = pageRows.map((r: { id: string; sort_value: string }) => r.id);

  if (ids.length === 0) {
    return { items: [], nextCursor: null, hasMore: false };
  }

  const products = await withTransientReadRetry(() => prisma.product.findMany({
    // Re-check visibility when hydrating: a listing/seller may have changed
    // since the raw search query ran.
    where: { id: { in: ids }, status: "ACTIVE", ...NON_DEMO_LISTING, OR: [{ seller: { verificationStatus: "VERIFIED" } }, { owner: { role: { in: ["ADMIN", "SUPER_ADMIN"] } } }], category: { isActive: true, slug: { notIn: ["vehicles", "property"] } } },
    select: PUBLIC_PRODUCT_SELECT,
  }));

  const byId = new Map<string, (typeof products)[number]>(
    products.map((p: { id: string }) => [p.id, p as (typeof products)[number]])
  );
  const items = ids
    .map((id: string) => byId.get(id))
    .filter((p: (typeof products)[number] | undefined): p is (typeof products)[number] => !!p);

  const last = pageRows[pageRows.length - 1];
  const nextCursor = hasMore && last ? encodeCursor(last.sort_value, last.id) : null;

  return { items: items.map(toPublicProduct), nextCursor, hasMore };
}

export async function getListingBySlug(rawSlug: string) {
  // Next.js/URL decoding already turned %20 back into a space by the time
  // the param arrives, but a slug stored WITH spaces can still mismatch
  // because the canonical card link encodes the URL. Normalize & fall
  // back to a space-insensitive match so legacy/demo rows (e.g.
  // "seed Tecno Camon 30") resolve from either the hyphenated or spaced
  // form of their slug.
  const slug = sanitizeSlug(rawSlug);
  const product = await prisma.product.findFirst({
    where: {
      OR: [
        // Prisma string filters are case-sensitive by default, and the one
        // legacy/demo row ("seed Tecno Camon 30") also stores capitals, so
        // the space-restored variant must match case-insensitively too.
        { slug: { equals: slug, mode: "insensitive" } },
        { slug: { equals: rawSlug, mode: "insensitive" } },
        { slug: { equals: slug.replace(/-/g, " "), mode: "insensitive" } },
      ],
      category: { slug: { notIn: ["vehicles", "property"] } },
    },
    // ownerId is used only by server-side visibility/contact checks.
    select: { ...PUBLIC_PRODUCT_SELECT, stockConfirmedAt: true, ownerId: true, owner: { select: { role: true } } },
  });
  return product ? { ...toPublicProduct(product), stockConfirmedAt: product.stockConfirmedAt, ownerId: product.ownerId, ownerRole: product.owner.role } : null;
}

/**
 * Canonical by-id lookup backing `/marketplace/[productId]`. `productId` is a
 * UUID column, so an id that isn't one is answered with `null` instead of
 * letting Postgres raise a malformed-UUID error on every probe.
 */
export async function getListingById(productId: string) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(productId)) {
    return null;
  }
  const product = await prisma.product.findFirst({
    where: { id: productId, category: { slug: { not: "vehicles" } } },
    select: { ...PUBLIC_PRODUCT_SELECT, stockConfirmedAt: true, ownerId: true, owner: { select: { role: true } } },
  });
  return product ? { ...toPublicProduct(product), stockConfirmedAt: product.stockConfirmedAt, ownerId: product.ownerId, ownerRole: product.owner.role } : null;
}

export async function getSimilarListings(productId: string, categoryId: string, county: string) {
  const products = await prisma.product.findMany({
    where: {
      id: { not: productId },
      status: "ACTIVE",
      ...NON_DEMO_LISTING,
      category: { slug: { not: "vehicles" } },
      seller: { verificationStatus: "VERIFIED" },
      OR: [{ categoryId }, { county }],
    },
    select: PUBLIC_PRODUCT_SELECT,
    orderBy: { publishedAt: "desc" },
    take: 8,
  });
  return products.map(toPublicProduct);
}

/** Trigram-powered type-ahead over titles (uses the pg_trgm index from
 * manual_product_search.sql) — prefix/fuzzy matching is what a
 * search-as-you-type box needs, not full-text ranking. */
export async function getSearchSuggestions(query: string, limit = 6) {
  if (!query.trim() || query.trim().length < 2) return [];

  const rows = await prisma.$queryRaw<{ title: string; slug: string }[]>`
    SELECT p.title, p.slug
    FROM products p
    JOIN sellers s ON s.id = p.seller_id AND s.verification_status = 'VERIFIED'
    JOIN categories c ON c.id = p.category_id
    WHERE p.status = 'ACTIVE' AND p.slug !~* '^seed[-[:space:]]' AND c.slug <> 'vehicles' AND p.title % ${query.trim()}
    ORDER BY similarity(p.title, ${query.trim()}) DESC
    LIMIT ${limit}
  `;
  return rows;
}

/** "Trending" for the search page's empty-query state: real product
 * titles ranked by view count, not curated copy — see landing-data.ts for
 * why the marketing page still uses editorial content instead. */
export async function getTrendingSearchTerms(limit = 6) {
  const rows = await prisma.product.findMany({
    where: { status: "ACTIVE", ...NON_DEMO_LISTING, category: { slug: { not: "vehicles" } }, seller: { verificationStatus: "VERIFIED" } },
    orderBy: { viewCount: "desc" },
    take: limit,
    select: { title: true },
  });
  return rows.map((r: { title: string }) => r.title);
}
