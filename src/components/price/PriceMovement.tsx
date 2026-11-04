"use client"

import { useEffect, useRef, useState } from "react"
import { cn } from "@/lib/utils"

export type PriceDirection = "up" | "down" | "same"

export function usePriceDirection(value: number): PriceDirection {
  const [dir, setDir] = useState<PriceDirection>("same")
  const prevRef = useRef<number>(value)

  useEffect(() => {
    const prev = prevRef.current
    if (value > prev) setDir("up")
    else if (value < prev) setDir("down")
    else setDir("same")
    prevRef.current = value
  }, [value])

  return dir
}

export function priceMovementClass(dir: PriceDirection, base?: string): string {
  const color =
    dir === "up" ? "text-emerald-500" : dir === "down" ? "text-red-500" : ""
  return cn(base, color || undefined)
}

export function PriceArrow({
  dir,
  className,
  label,
}: {
  dir: PriceDirection
  className?: string
  label?: string
}) {
  const glyph = dir === "up" ? "▲" : dir === "down" ? "▼" : ""
  const color =
    dir === "up"
      ? "text-emerald-500"
      : dir === "down"
        ? "text-red-500"
        : "text-muted-foreground"
  const role =
    dir === "up" || dir === "down" ? (dir === "up" ? "increased" : "decreased") : "unchanged"
  // An unchanged price stays neutral without a decorative dash. The status is
  // still announced to assistive technology.
  if (!glyph) {
    return <span className="sr-only">{label ? `${label}: ${role}` : role}</span>
  }
  return (
    <span
      aria-label={label ? `${label}: ${role}` : role}
      role="img"
      className={cn("inline-flex items-center", color, className)}
    >
      <span aria-hidden>{glyph}</span>
    </span>
  )
}

export function PriceDisplay({
  value,
  locale,
  className,
  baseClass,
}: {
  value: number
  locale: string
  className?: string
  baseClass?: string
}) {
  const dir = usePriceDirection(value)
  const formatted = value.toLocaleString(locale, {
    maximumFractionDigits: 2,
  })
  return (
    <span className={cn("inline-flex items-center gap-1", className)}>
      <PriceArrow dir={dir} label={value.toLocaleString(locale)} className="text-[9px] leading-none opacity-80" />
      <span className={cn(priceMovementClass(dir, baseClass))}>{formatted}</span>
    </span>
  )
}