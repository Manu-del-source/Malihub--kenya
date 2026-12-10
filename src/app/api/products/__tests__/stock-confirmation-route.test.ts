import { before, beforeEach, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";

import {
  createFakeMarketplaceStore,
  seedCategory,
  seedProduct,
  seedSeller,
  type FakeMarketplaceStore,
} from "@/services/__tests__/fake-marketplace-store";

/**
 * `POST /api/products/[id]/stock-confirmation` route shell.
 *
 * The route is a thin wrapper over the (unit-tested) inventory service, so
 * what matters here is the shell itself:
 *  - no session → 401, always;
 *  - cross-origin mutations are rejected (CSRF) before anything else;
 *  - the product id comes from the PATH, identity from the session — the
 *    body carries nothing;
 *  - a forged/non-uuid id never reaches the service;
 *  - idempotency and the not_applicable rules surface as clean status codes.
 *
 * `@/lib/auth` and `@/lib/prisma` are substituted at the module boundary;
 * the route handler, CSRF guard, rate limiter (fail-open without Redis) and
 * the inventory service all run for real.
 */

const store: FakeMarketplaceStore = createFakeMarketplaceStore();

type SessionUser = { id: string; email: string; role: string } | null;
let sessionUser: SessionUser = null;

mock.module("server-only", { namedExports: {} });
mock.module("@/lib/prisma", { namedExports: { prisma: store } });
mock.module("@/lib/auth", {
  namedExports: {
    getCurrentUser: async () =>
      sessionUser ? { identity: { authUserId: "neon-1" }, user: sessionUser } : null,
    isAdministratorRole: () => false,
  },
});

let route: typeof import("@/app/api/products/[id]/stock-confirmation/route");

const BUYER = "buyer-route";
const OWNER = "seller-route";

function request(id: string, { origin = "http://localhost:3000" }: { origin?: string | null } = {}) {
  const headers = new Headers({ host: "localhost:3000" });
  if (origin) headers.set("origin", origin);
  return new NextRequest(`http://localhost:3000/api/products/${id}/stock-confirmation`, {
    method: "POST",
    headers,
  });
}

function params(id: string) {
  return { params: Promise.resolve({ id }) };
}

function seedUnknownSupplierListing() {
  const seller = seedSeller(store, { userId: OWNER });
  const category = seedCategory(store);
  const product = seedProduct(store, {
    sellerId: seller.id,
    ownerId: OWNER,
    categoryId: category.id,
    title: "Unknown-count supplier listing",
    quantity: 0,
    priceCents: 90_000,
    status: "ACTIVE",
    inventorySource: "SUPPLIER_STOCK",
    stockAvailability: "IN_STOCK",
    stockConfirmedAt: null,
  });
  return product;
}

before(async () => {
  route = await import("@/app/api/products/[id]/stock-confirmation/route");
});

beforeEach(() => {
  for (const table of Object.values(store.tables)) table.clear();
  sessionUser = null;
});

describe("POST /api/products/[id]/stock-confirmation", () => {
  it("rejects cross-origin requests before anything else (CSRF)", async () => {
    const response = await route.POST(
      request("2d9f5a10-0000-4000-8000-000000000001", { origin: "https://evil.example" }),
      params("2d9f5a10-0000-4000-8000-000000000001")
    );
    assert.equal(response.status, 403);
  });

  it("returns 401 without a session", async () => {
    const id = "2d9f5a10-0000-4000-8000-000000000002";
    const response = await route.POST(request(id), params(id));
    assert.equal(response.status, 401);
    assert.equal(store.tables.stockConfirmationRequests.size, 0);
  });

  it("creates a request from the session identity and is idempotent", async () => {
    sessionUser = { id: BUYER, email: "b@example.com", role: "BUYER" };
    const product = seedUnknownSupplierListing();

    const first = await route.POST(request(product.id), params(product.id));
    assert.equal(first.status, 201);
    const firstBody = await first.json();
    assert.equal(firstBody.success, true);
    assert.equal(firstBody.data.state, "requested");

    const second = await route.POST(request(product.id), params(product.id));
    assert.equal(second.status, 200);
    const secondBody = await second.json();
    assert.equal(secondBody.data.state, "already_requested");

    const rows = [...store.tables.stockConfirmationRequests.values()];
    assert.equal(rows.length, 1, "one live request per (product, buyer)");
    assert.equal(rows[0]!.buyerId, BUYER, "identity comes from the session, not the body");
    assert.equal(rows[0]!.productId, product.id);
  });

  it("rejects a non-uuid product id with 404", async () => {
    sessionUser = { id: BUYER, email: "b@example.com", role: "BUYER" };
    const response = await route.POST(request("../../etc/pass"), params("../../etc/pass"));
    assert.equal(response.status, 404);
    assert.equal(store.tables.stockConfirmationRequests.size, 0);
  });

  it("maps not_applicable (own stock / known count) to 409", async () => {
    sessionUser = { id: BUYER, email: "b@example.com", role: "BUYER" };
    const seller = seedSeller(store, { userId: OWNER });
    const category = seedCategory(store);
    const own = seedProduct(store, {
      sellerId: seller.id,
      ownerId: OWNER,
      categoryId: category.id,
      quantity: 5,
      status: "ACTIVE",
      inventorySource: "OWN_STOCK",
      stockAvailability: null,
    });

    const response = await route.POST(request(own.id), params(own.id));
    assert.equal(response.status, 409);
    const body = await response.json();
    assert.equal(body.code, "not_applicable");
    assert.equal(store.tables.stockConfirmationRequests.size, 0);
  });

  it("maps an unknown product to 404", async () => {
    sessionUser = { id: BUYER, email: "b@example.com", role: "BUYER" };
    const id = "2d9f5a10-0000-4000-8000-00000000ffff";
    const response = await route.POST(request(id), params(id));
    assert.equal(response.status, 404);
  });
});
