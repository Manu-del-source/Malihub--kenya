import { ListingGridSkeleton } from "@/components/marketplace/listing-skeleton";
import { Container } from "@/components/ui/container";

export default function MarketplaceLoading() {
  return (
    <Container className="flex flex-col gap-6 py-6">
      <p role="status" className="text-lg font-semibold">Loading marketplace…</p>
      <ListingGridSkeleton count={8} />
    </Container>
  );
}
