import type { Metadata } from "next";
import { Container } from "@/components/ui/container";
import { requireAdministrator } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { SeasonalModeControl } from "./seasonal-mode-control";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Seasonal mode" };

export default async function SeasonalModePage() {
  await requireAdministrator();
  const setting = await prisma.siteExperienceSetting.findUnique({ where: { id: "global" } });

  return (
    <Container className="flex flex-col gap-6 py-8">
      <header>
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">Storefront appearance</p>
        <h1 className="mt-1 font-display text-3xl font-medium">Seasonal mode</h1>
        <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
          Activate or schedule a seasonal look across MaliHub. Scheduled changes happen automatically without a redeployment.
        </p>
      </header>
      <SeasonalModeControl
        initialSeason={setting?.season ?? "none"}
        initialMessage={setting?.message ?? ""}
        initialStartsAt={setting?.startsAt?.toISOString() ?? null}
        initialEndsAt={setting?.endsAt?.toISOString() ?? null}
      />
    </Container>
  );
}
