import { Skeleton } from "@/components/ui/skeleton";

export default function NewsAnalyticsLoading() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <Skeleton className="mb-8 h-9 w-72 rounded-full shimmer" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, index) => (
          <Skeleton key={index} className="h-40 rounded-xl shimmer" />
        ))}
      </div>
    </div>
  );
}
