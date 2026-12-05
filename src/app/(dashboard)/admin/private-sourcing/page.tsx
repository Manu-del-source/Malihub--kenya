import type { Metadata } from "next";
import { Container } from "@/components/ui/container";
import { requireAdministrator } from "@/lib/auth";
import { PrivateSourcingWorkspace } from "@/components/shell/admin/private-sourcing-workspace";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Private sourcing — Admin" };

export default async function PrivateSourcingPage() {
  await requireAdministrator();
  return (
    <Container className="py-8">
      <header className="mb-7">
        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">MaliHub admin</p>
        <h1 className="mt-2 font-display text-3xl font-medium">Private local sourcing</h1>
        <p className="mt-2 max-w-3xl text-sm text-muted-foreground">
          Source products from local Kenyan shops after a buyer places an order. Keep supplier
          identity and purchase costs private, verify availability manually, and create draft
          listings under your own seller account.
        </p>
      </header>
      <PrivateSourcingWorkspace />
    </Container>
  );
}
