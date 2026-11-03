import { Skeleton } from "@/components/ui/skeleton"

export default function Loading() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="space-y-6">
        <div className="space-y-2">
          <Skeleton className="h-8 w-48 shimmer" />
          <Skeleton className="h-4 w-72 shimmer" />
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-32 rounded-xl shimmer" />
          ))}
        </div>

        <div className="grid gap-6 lg:grid-cols-3">
          <Skeleton className="h-64 rounded-xl shimmer lg:col-span-2" />
          <Skeleton className="h-64 rounded-xl shimmer" />
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-48 rounded-xl shimmer" />
          ))}
        </div>
      </div>
    </div>
  )
}
