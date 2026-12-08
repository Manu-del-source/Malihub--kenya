import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Container } from "@/components/ui/container";
import { SellerApplicationForm } from "@/components/seller/seller-application-form";
import { requireUser } from "@/lib/auth";
import { isAdministratorRole } from "@/lib/auth/types";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Become a seller — MaliHub" };

export default async function SellerOnboardingPage() {
  const { user } = await requireUser();
  if (isAdministratorRole(user.role)) redirect("/admin/listings");
  if (!user.onboarded) redirect("/complete-profile?redirectTo=%2Fseller%2Fonboarding");

  const [seller, profile] = await Promise.all([
    prisma.seller.findUnique({
      where: { userId: user.id },
      select: {
        businessName: true,
        description: true,
        county: true,
        subCounty: true,
        kraPin: true,
        verificationStatus: true,
      },
    }),
    prisma.profile.findUnique({
      where: { userId: user.id },
      select: { fullName: true },
    }),
  ]);

  // Existing buyers do not need a separately-created seller record. The
  // application action creates it atomically when they submit valid details.
  const application = seller ?? {
    businessName: profile?.fullName ?? "",
    description: null,
    county: "",
    subCounty: null,
    kraPin: null,
    verificationStatus: "UNVERIFIED" as const,
  };

  return (
    <Container className="max-w-3xl py-10 sm:py-14">
      <div className="mb-8">
        <p className="text-sm font-semibold uppercase tracking-[0.18em] text-primary-300">
          MaliHub seller programme
        </p>
        <h1 className="mt-2 font-display text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
          Apply to sell on MaliHub
        </h1>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground sm:text-base">
          Set up your shop profile so buyers know who they are purchasing from. MaliHub reviews seller applications before approving sellers to publish new listings.
        </p>
      </div>
      <div className="rounded-2xl border border-border bg-card/90 p-5 shadow-2xl shadow-black/20 sm:p-8">
        <SellerApplicationForm application={application} />
      </div>
    </Container>
  );
}
