import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { NON_DEMO_LISTING } from "@/lib/catalog/demo-listings";
import { summarizeFeedback } from "@/lib/seller-feedback";

const purchase = {
  status: { in: ["DELIVERED", "COMPLETED"] },
  payments: { some: { status: "SUCCESS", amountCents: { gt: 0 } } },
  refunds: { none: { status: { in: ["PENDING", "PROCESSING", "COMPLETED"] } } },
  items: { some: {}, every: { product: NON_DEMO_LISTING } },
} satisfies Prisma.OrderWhereInput;

export function reviewableBy(buyerId: string): Prisma.OrderWhereInput {
  return {
    ...purchase, buyerId, seller: { userId: { not: buyerId } },
    reviews: { none: { authorId: buyerId, direction: "BUYER_TO_SELLER" } },
  };
}

export async function sellerFeedback(seller: Prisma.SellerWhereInput) {
  const [completed, reviews] = await Promise.all([
    prisma.order.count({ where: { ...purchase, seller, buyer: { seller: { isNot: seller } }, status: "COMPLETED" } }),
    prisma.orderReview.findMany({
      where: { direction: "BUYER_TO_SELLER", order: { ...purchase, seller } },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: {
        rating: true, comment: true, authorId: true, revieweeId: true,
        order: { select: { buyerId: true, seller: { select: { userId: true } } } },
      },
    }),
  ]);
  return { completed, ...summarizeFeedback(reviews) };
}
