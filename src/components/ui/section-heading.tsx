import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Consistent section header: a gold icon tile, a gradient headline and an
 * optional subtitle/action. Used across public pages and admin screens so the
 * typography and spacing stay uniform.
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
        "flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between",
        className
      )}
    >
      <div className="flex items-center gap-3">
        {Icon && (
          <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-gold/10">
            <Icon className="size-5 text-gold" />
          </div>
        )}
        <div>
          <h2 id={id} className="text-xl font-bold tracking-tight text-foreground">
            {title}
          </h2>
          {subtitle && <p className="text-sm text-muted-foreground">{subtitle}</p>}
        </div>
      </div>
      {action}
    </div>
  );
}
