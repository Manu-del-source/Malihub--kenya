"use server";
import { revalidatePath } from "next/cache";
import { requireAdministratorAction } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { logServerError } from "@/lib/safe-log";
import { administer, SettlementError } from "@/services/seller-settlement";
import type { Outcome } from "@/components/settlements/form";

export async function updateSettlement(_: Outcome, data: FormData): Promise<Outcome> {
  const auth = await requireAdministratorAction();
  if (!auth.ok) return { error: auth.error };
  if (process.env.MALIHUB_MANUAL_SETTLEMENTS !== "true") return { error: "Settlement changes are disabled." };
  try {
    await administer(prisma, auth.user.id, Object.fromEntries(data));
  } catch (error) {
    if (error instanceof SettlementError) return { error: error.message };
    logServerError("Manual settlement conflict or failure", error);
    return {
      error: "Reload and reconcile the last action and reference before retrying. Never repeat a transfer.",
    };
  }
  revalidatePath("/admin/settlements");
  revalidatePath("/admin/reports");
  revalidatePath("/seller/earnings");
  return { message: "Saved. No funds were transferred by MaliHub software." };
}
