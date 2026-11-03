import * as React from "react"
import { Input as InputPrimitive } from "@base-ui/react/input"

import { cn } from "@/lib/utils"

/**
 * Reference input: pill shape (980px), white fill, Steel hairline outline,
 * Ink text. Textareas keep a softer 20px corner because a pill cannot wrap.
 */
function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <InputPrimitive
      type={type}
      data-slot="input"
      className={cn(
        "flex h-10 w-full min-w-0 rounded-full border border-[var(--apple-steel)] bg-card px-4 py-2 text-[15px] text-foreground transition-colors outline-none file:inline-flex file:h-6 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-[var(--apple-steel)] focus-visible:border-[var(--apple-pricing-blue)] focus-visible:ring-2 focus-visible:ring-[var(--apple-pricing-blue)]/25 disabled:pointer-events-none disabled:cursor-not-allowed disabled:bg-[var(--apple-control-gray)] disabled:opacity-60 aria-invalid:border-destructive aria-invalid:ring-2 aria-invalid:ring-destructive/20",
        className
      )}
      {...props}
    />
  )
}

export { Input }
