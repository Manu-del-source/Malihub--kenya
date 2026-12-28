"use server";
import { revalidatePath } from "next/cache";
import { requireSellerAccess } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { requestDestination, SettlementError } from "@/services/seller-settlement";
import type { Outcome } from "@/components/settlements/form";

export async function submitDestination(_: Outcome, data: FormData): Promise<Outcome> {
  const { user } = await requireSellerAccess();
  if (process.env.MALIHUB_MANUAL_SETTLEMENTS !== "true")
    return { error: "Destination requests are disabled." };
  try {
    await requestDestination(prisma, user.id, { kind: data.get("kind"), tail: data.get("tail") });
  } catch (error) {
    return {
      error:
        error instanceof SettlementError
          ? error.message
          : "Unable to submit. Refresh to check pending requests.",
    };
  }
  revalidatePath("/seller/earnings");
  revalidatePath("/admin/settlements");
  return { message: "Submitted for manual verification." };
}
