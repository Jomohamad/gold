"use client"

import { TrendingUp, TrendingDown } from "lucide-react"
import { cn } from "@/lib/utils"

interface GoldPrice {
  karat: string
  label: string
  price: number
  change: number
}

const defaultPrices: GoldPrice[] = [
  { karat: "24", label: "عيار 24", price: 3250, change: 12.5 },
  { karat: "21", label: "عيار 21", price: 2843.75, change: 8.75 },
  { karat: "18", label: "عيار 18", price: 2437.5, change: -5.25 },
  { karat: "14", label: "عيار 14", price: 1895.83, change: 3.1 },
  { karat: "USD", label: "الدولار", price: 49.52, change: 0.15 },
  { karat: "EGP", label: "الجنيه", price: 49.52, change: -0.08 },
]

function formatPrice(price: number) {
  return price.toLocaleString("ar-EG", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
}

export function PriceTicker() {
  const prices = defaultPrices

  const items = [...prices, ...prices]

  return (
    <div className="relative w-full overflow-hidden border-b border-border bg-card/50 py-1.5">
      <div className="pointer-events-none absolute inset-y-0 left-0 z-10 w-16 bg-gradient-to-r from-background to-transparent" />
      <div className="pointer-events-none absolute inset-y-0 right-0 z-10 w-16 bg-gradient-to-l from-background to-transparent" />

      <div className="ticker-scroll flex w-max items-center gap-6 px-4">
        {items.map((item, i) => {
          const isPositive = item.change >= 0
          return (
            <div
              key={`${item.karat}-${i}`}
              className="flex items-center gap-2 text-xs"
            >
              <span className="font-medium text-muted-foreground">
                {item.label}
              </span>
              <span className="font-semibold text-foreground">
                {formatPrice(item.price)}
              </span>
              <span
                className={cn(
                  "flex items-center gap-0.5 font-medium",
                  isPositive ? "text-emerald-500" : "text-red-500"
                )}
              >
                {isPositive ? (
                  <TrendingUp className="size-3" />
                ) : (
                  <TrendingDown className="size-3" />
                )}
                {isPositive ? "+" : ""}
                {item.change.toFixed(2)}
              </span>
            </div>
          )
        })}
      </div>
    </div>
  )
}
