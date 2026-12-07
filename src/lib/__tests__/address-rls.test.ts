import assert from "node:assert/strict";
import { before, beforeEach, describe, it, mock } from "node:test";
import type { Prisma } from "@prisma/client";

const userId = "aabbccdd-0000-4000-8000-000000000001";
const calls: unknown[] = [];
let failSetup = false;
const tx = {
  $executeRaw: async (parts: TemplateStringsArray) => {
    calls.push(parts.join(""));
    if (failSetup) throw new Error("role unavailable");
  },
  $queryRaw: async (parts: TemplateStringsArray, id: string) => {
    calls.push([parts.join("?"), id]);
  },
} as unknown as Prisma.TransactionClient;

mock.module("server-only", { namedExports: {} });
mock.module("@/lib/prisma", {
  namedExports: {
    prisma: {
      $transaction: async (work: (client: Prisma.TransactionClient) => Promise<unknown>) => {
        calls.push("transaction");
        return work(tx);
      },
    },
  },
});

describe("address RLS transaction", () => {
  let withAddressRls: typeof import("../address-rls").withAddressRls;
  before(async () => {
    ({ withAddressRls } = await import("../address-rls"));
  });
  beforeEach(() => {
    calls.length = 0;
    failSetup = false;
  });
  it("switches role locally, binds identity, then uses the same transaction", async () => {
    const result = await withAddressRls(userId, async (client) => {
      assert.equal(client, tx);
      calls.push("work");
      return 42;
    });
    assert.equal(result, 42);
    assert.deepEqual(calls, [
      "transaction",
      "SET LOCAL ROLE malihub_address_access",
      ["SELECT set_config('app.user_id', ?, true)", userId],
      "work",
    ]);
  });
  it("never uses owner credentials on setup failure", async () => {
    failSetup = true;
    await assert.rejects(withAddressRls(userId, async () => {
      assert.fail("must not execute work");
    }), /role unavailable/);
  });
  it("rejects invalid identity before opening a transaction", async () => {
    await assert.rejects(withAddressRls("invalid", async () => {
      assert.fail("must not execute work");
    }), /Resolved MaliHub user ID required/);
    assert.deepEqual(calls, []);
  });
});
