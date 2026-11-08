import { Skeleton } from "@/components/ui/skeleton";

export default function NewsReportsLoading() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="space-y-8">
        <div className="flex items-center gap-3">
          <Skeleton className="size-10 rounded-full shimmer" />
          <div className="space-y-2">
            <Skeleton className="h-7 w-44 shimmer" />
            <Skeleton className="h-4 w-80 shimmer" />
          </div>
        </div>
        <Skeleton className="h-9 w-72 rounded-full shimmer" />
        {Array.from({ length: 2 }).map((_, group) => (
          <div key={group} className="space-y-3">
            <Skeleton className="h-5 w-40 shimmer" />
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: 6 }).map((_, index) => (
                <Skeleton key={index} className="h-32 rounded-xl shimmer" />
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
