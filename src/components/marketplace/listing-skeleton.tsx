export function ListingCardSkeleton() {
  return (
    <div className="overflow-hidden rounded-lg border border-border/80 bg-card">
      <div className="skeleton aspect-square" />
      <div className="flex flex-col gap-1.5 p-2.5 sm:p-3">
        <div className="skeleton h-4 w-11/12 rounded" />
        <div className="skeleton h-4 w-2/3 rounded" />
        <div className="skeleton mt-1 h-6 w-1/2 rounded" />
        <div className="skeleton h-3 w-3/4 rounded" />
        <div className="mt-1 border-t border-border pt-3">
          <div className="skeleton h-3 w-1/2 rounded" />
        </div>
      </div>
    </div>
  );
}

export function ListingGridSkeleton({ count = 10 }: { count?: number }) {
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3 xl:grid-cols-4 2xl:grid-cols-5">
      {Array.from({ length: count }).map((_, i) => (
        <ListingCardSkeleton key={i} />
      ))}
    </div>
  );
}
