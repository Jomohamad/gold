import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Consistent section header: a quiet mist icon tile, an Ink display heading
 * and an optional subtitle/action. Shared by public pages and admin screens.
 */
export function SectionHeading({
  icon: Icon,
  title,
  subtitle,
  action,
  className,
  id,
}: {
  icon?: LucideIcon;
  title: ReactNode;
  subtitle?: ReactNode;
  action?: ReactNode;
  className?: string;
  id?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between",
        className
      )}
    >
      <div className="flex items-center gap-3">
        {Icon && (
          <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-secondary">
            <Icon className="size-5 text-foreground" />
          </div>
        )}
        <div>
          <h2
            id={id}
            className="text-[24px] leading-[1.17] font-semibold tracking-[-0.02em] text-foreground"
          >
            {title}
          </h2>
          {subtitle && (
            <p className="mt-1 text-[14px] leading-[1.29] text-muted-foreground">
              {subtitle}
            </p>
          )}
        </div>
      </div>
      {action}
    </div>
  );
}
