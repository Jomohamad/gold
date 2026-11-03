import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * Multiline text input used by the forum, suggestions and admin forms.
 * Shares the reference tokens with `Input` but uses a 20px corner so wrapped
 * text keeps a comfortable measure.
 */
const Textarea = React.forwardRef<HTMLTextAreaElement, React.ComponentProps<"textarea">>(
  ({ className, ...props }, ref) => (
    <textarea
      ref={ref}
      className={cn(
        "flex min-h-[96px] w-full rounded-[20px] border border-[var(--apple-steel)] bg-card px-4 py-3 text-[15px] leading-relaxed text-foreground transition-colors",
        "placeholder:text-[var(--apple-steel)] focus-visible:border-[var(--apple-pricing-blue)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--apple-pricing-blue)]/25",
        "disabled:cursor-not-allowed disabled:bg-[var(--apple-control-gray)] disabled:opacity-60",
        className
      )}
      {...props}
    />
  )
);
Textarea.displayName = "Textarea";

export { Textarea };
