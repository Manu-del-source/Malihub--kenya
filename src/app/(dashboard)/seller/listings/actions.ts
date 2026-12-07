"use server";

import { rateLimit, formatRetryAfter } from "@/lib/rate-limit";
import { logServerError } from "@/lib/safe-log";

import { revalidatePath } from "next/cache";
import { getCurrentUser, isAdministratorRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { listingSchema, type ListingInput } from "@/lib/validations/listing";
import { productDetailPath } from "@/utils";
import {
  createListing,
  updateListing,
  deleteListing,
  archiveListing,
  unarchiveListing,
  markListingSold,
  duplicateListing,
  ListingServiceError,
} from "@/services/listing-service";
import type { ApiResult } from "@/types";

async function requireSeller(options: { allowAdminProvision?: boolean } = {}) {
  const user = (await getCurrentUser())?.user;
  if (!user) throw new ListingServiceError("You need to sign in first.");

  const isAdmin = isAdministratorRole(user.role);
  let seller = await prisma.seller.findUnique({
    where: { userId: user.id },
    select: { id: true, verificationStatus: true },
  });

  // Admin-created products still require a valid Seller foreign key. Give each
  // administrator a platform-managed catalog profile; product ownership remains
  // the administrator's own user id for auditability and access control.
  if (!seller && isAdmin && options.allowAdminProvision) {
    const profile = await prisma.profile.findUnique({
      where: { userId: user.id },
      select: { county: true },
    });
    seller = await prisma.seller.upsert({
      where: { userId: user.id },
      create: {
        userId: user.id,
        businessName: "MaliHub Admin Listings",
        slug: `malihub-admin-${user.id}`,
        description: "Platform-managed listings published by MaliHub administrators.",
        county: profile?.county || "Nairobi",
        verificationStatus: "UNVERIFIED",
      },
      update: {},
      select: { id: true, verificationStatus: true },
    });
  }

  if (!seller) {
    throw new ListingServiceError("Complete your seller setup before listing an item.");
  }

  return { userId: user.id, sellerId: seller.id, verificationStatus: seller.verificationStatus, isAdmin };
}

async function requireListingAllowance(sellerId: string) {
  const limit = await rateLimit.listingCreate(sellerId);
  if (!limit.success) throw new ListingServiceError(`Too many listing attempts. Try again in ${formatRetryAfter(limit.reset)}.`);
}

async function requireActiveCategory(categorySlug: string) {
  const category = await prisma.category.findFirst({
    where: { slug: categorySlug, isActive: true },
    select: { id: true },
  });
  if (!category) throw new ListingServiceError("Select an available category.");
}

function toResult<T>(fn: () => Promise<T>): Promise<ApiResult<T>> {
  return fn()
    .then((data) => ({ success: true as const, data }))
    .catch((error) => {
      if (error instanceof ListingServiceError) {
        return { success: false as const, error: error.message };
      }
      logServerError("Listing action failed", error);
      return { success: false as const, error: "Something went wrong. Please try again." };
    });
}

export async function createListingAction(
  input: ListingInput
): Promise<ApiResult<{ slug: string }>> {
  const parsed = listingSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: "Invalid input", fieldErrors: parsed.error.flatten().fieldErrors };
  }

  return toResult(async () => {
    await requireActiveCategory(parsed.data.categorySlug);
    const { userId, sellerId, verificationStatus, isAdmin } = await requireSeller({
      allowAdminProvision: true,
    });
    if (!isAdmin && verificationStatus !== "VERIFIED") {
      throw new ListingServiceError("Complete your seller application and wait for MaliHub approval before publishing listings.");
    }
    await requireListingAllowance(sellerId);
    const product = await createListing(userId, sellerId, parsed.data);
    revalidatePath("/seller/listings");
    revalidatePath("/search");
    revalidatePath("/marketplace");
    return { slug: product.slug };
  });
}

export async function updateListingAction(
  productId: string,
  input: ListingInput
): Promise<ApiResult<{ slug: string }>> {
  const parsed = listingSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: "Invalid input", fieldErrors: parsed.error.flatten().fieldErrors };
  }

  return toResult(async () => {
    await requireActiveCategory(parsed.data.categorySlug);
    const { userId, verificationStatus } = await requireSeller();
    if (parsed.data.status === "ACTIVE" && verificationStatus !== "VERIFIED") {
      throw new ListingServiceError("Complete seller verification before publishing a listing.");
    }
    const product = await updateListing(productId, userId, parsed.data);
    revalidatePath("/seller/listings");
    revalidatePath(productDetailPath(product.slug));
    return { slug: product.slug };
  });
}

export async function deleteListingAction(productId: string): Promise<ApiResult<null>> {
  return toResult(async () => {
    const { userId } = await requireSeller();
    await deleteListing(productId, userId);
    revalidatePath("/seller/listings");
    revalidatePath("/marketplace");
    revalidatePath("/search");
    return null;
  });
}

export async function archiveListingAction(productId: string): Promise<ApiResult<null>> {
  return toResult(async () => {
    const { userId } = await requireSeller();
    await archiveListing(productId, userId);
    revalidatePath("/seller/listings");
    return null;
  });
}

export async function unarchiveListingAction(productId: string): Promise<ApiResult<null>> {
  return toResult(async () => {
    const { userId, verificationStatus } = await requireSeller();
    if (verificationStatus !== "VERIFIED") {
      throw new ListingServiceError("Your seller account must be verified before republishing listings.");
    }
    await unarchiveListing(productId, userId);
    revalidatePath("/seller/listings");
    return null;
  });
}

export async function markListingSoldAction(productId: string): Promise<ApiResult<null>> {
  return toResult(async () => {
    const { userId } = await requireSeller();
    await markListingSold(productId, userId);
    revalidatePath("/seller/listings");
    return null;
  });
}

export async function duplicateListingAction(
  productId: string
): Promise<ApiResult<{ id: string }>> {
  return toResult(async () => {
    const { userId, sellerId, verificationStatus } = await requireSeller();
    if (verificationStatus !== "VERIFIED") {
      throw new ListingServiceError("Your seller account must be verified before creating another listing.");
    }
    await requireListingAllowance(sellerId);
    const duplicate = await duplicateListing(productId, userId);
    revalidatePath("/seller/listings");
    return { id: duplicate.id };
  });
}
