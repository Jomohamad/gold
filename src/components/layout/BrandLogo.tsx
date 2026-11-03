import Image from "next/image"
import { cn } from "@/lib/utils"

/** Single source of truth for the official egoldlive.com logo. */
export const BRAND_LOGO_SRC = "/images/egoldlive-logo.png"
export const BRAND_LOGO_WIDTH = 776
export const BRAND_LOGO_HEIGHT = 518

type BrandLogoProps = {
  /** Controls the box height. The logo keeps its aspect ratio inside it. */
  className?: string
  imageClassName?: string
  alt?: string
  priority?: boolean
  /** Adds the white plate the logo is designed on, so it reads on dark surfaces. */
  framed?: boolean
}

export function BrandLogo({
  className,
  imageClassName,
  alt = "egoldlive.com",
  priority = false,
  framed = true,
}: BrandLogoProps) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center justify-center overflow-hidden",
        framed && "rounded-lg bg-white ring-1 ring-black/5 dark:ring-white/10",
        className
      )}
    >
      <Image
        src={BRAND_LOGO_SRC}
        alt={alt}
        width={BRAND_LOGO_WIDTH}
        height={BRAND_LOGO_HEIGHT}
        sizes="160px"
        priority={priority}
        draggable={false}
        className={cn("h-full w-auto max-w-full object-contain", imageClassName)}
      />
    </span>
  )
}
