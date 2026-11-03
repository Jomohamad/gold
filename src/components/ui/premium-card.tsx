import type { HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

/**
 * Flat reference surface with a 28px corner and hairline edge. A thin wrapper
 * over `.surface-premium` so every screen shares one card look.
 */
export function PremiumCard({
  className,
  interactive = false,
  ...props
}: HTMLAttributes<HTMLDivElement> & { interactive?: boolean }) {
  return (
    <div
      className={cn(
        "surface-premium rounded-[28px]",
        interactive && "elevate",
        className
      )}
      {...props}
    />
  );
}
