import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

/**
 * Address-book operations run under a NOLOGIN, non-owner, non-BYPASSRLS role.
 * Only pass the internal user ID resolved from a verified server session.
 * Both settings are transaction-local, including on pooled connections.
 * Never fall back to the owner on a missing role or failed setup.
 */
export async function withAddressRls<T>(
  userId: string,
  work: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId)) {
    throw new Error("Resolved MaliHub user ID required");
  }
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SET LOCAL ROLE malihub_address_access`;
    await tx.$queryRaw`SELECT set_config('app.user_id', ${userId}, true)`;
    return work(tx);
  });
}
