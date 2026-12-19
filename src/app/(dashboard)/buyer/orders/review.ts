"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { parseFeedback } from "@/lib/seller-feedback";
import { reviewableBy } from "@/services/seller-feedback";

export async function rateSeller(_previous: string, form: FormData): Promise<string> {
  const { user } = await requireUser();
  const orderId = form.get("orderId");
  const feedback = parseFeedback(form.get("rating"), form.get("comment"));
  if (!feedback || typeof orderId !== "string" || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(orderId)) {
    return "Choose a rating from 1 to 5.";
  }
  try {
    const saved = await prisma.$transaction(async tx => {
      const order = await tx.order.findFirst({
        where: { id: orderId, ...reviewableBy(user.id) },
        select: { seller: { select: { userId: true } } },
      });
      if (!order) return false;
      const result = await tx.orderReview.createMany({
        data: [{ orderId, authorId: user.id, revieweeId: order.seller.userId,
          direction: "BUYER_TO_SELLER", ...feedback }],
        skipDuplicates: true,
      });
      return result.count === 1;
    }, { isolationLevel: "Serializable" });
    if (!saved) return "This order is already reviewed or no longer eligible.";
  } catch {
    return "Could not save your review. Please try again.";
  }
  revalidatePath("/buyer/orders");
  revalidatePath("/buyer/orders/" + orderId);
  revalidatePath("/sellers/[slug]", "page");
  return "saved";
}
