import type { HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

/**
 * Elevated surface with a hairline gold edge and an optional hover lift.
 * A thin wrapper over the `.surface-premium` / `.elevate` utilities so screens
 * share one card look instead of re-styling borders and shadows each time.
 */
export function PremiumCard({
  className,
  interactive = false,
  ...props
}: HTMLAttributes<HTMLDivElement> & { interactive?: boolean }) {
  return (
    <div
      className={cn(
        "surface-premium rounded-2xl",
        interactive && "elevate elevate-gold",
        className
      )}
      {...props}
    />
  );
}
