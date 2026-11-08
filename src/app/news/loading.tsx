import { Skeleton } from "@/components/ui/skeleton";

/** Shared skeleton for the News, Reports and Analytics route segments. */
export default function NewsLoading() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="space-y-6">
        <div className="flex items-center gap-3">
          <Skeleton className="size-10 rounded-full shimmer" />
          <div className="space-y-2">
            <Skeleton className="h-7 w-40 shimmer" />
            <Skeleton className="h-4 w-72 shimmer" />
          </div>
        </div>
        <Skeleton className="h-9 w-72 rounded-full shimmer" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, index) => (
            <Skeleton key={index} className="h-52 rounded-xl shimmer" />
          ))}
        </div>
      </div>
    </div>
  );
}
