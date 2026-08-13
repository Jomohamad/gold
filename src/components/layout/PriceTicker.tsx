"use client"

import { useState, useEffect } from "react"
import { TrendingUp, TrendingDown } from "lucide-react"
import { cn } from "@/lib/utils"
import { useGoldPrices } from "@/hooks/use-gold"
import { useLanguage } from "@/contexts/language-context"

interface TickerItem {
  karat: string
  label: string
  price: number
  change: number
}

function formatPrice(price: number, locale: string) {
  return price.toLocaleString(locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
}

export function PriceTicker() {
  const { data } = useGoldPrices()
  const { lang } = useLanguage()
  const [scrolled, setScrolled] = useState(false)

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 10)
    window.addEventListener("scroll", onScroll, { passive: true })
    return () => window.removeEventListener("scroll", onScroll)
  }, [])

  const pricesData = data?.prices ?? []
  const locale = lang === "ar" ? "ar-EG" : "en-US"

  const items: TickerItem[] = pricesData.map((p) => ({
    karat: p.karat,
    label: lang === "ar" ? p.name_ar : p.name_en,
    price: p.sell_price,
    change: p.sell_price - p.buy_price,
  }))

  if (items.length === 0) return null

  const duplicated = [...items, ...items]

  return (
    <div
      className={cn(
        "relative w-full overflow-hidden border-b border-border py-1.5",
        scrolled ? "glass" : "bg-card/50"
      )}
    >
      <div className="pointer-events-none absolute inset-y-0 left-0 z-10 w-16 bg-gradient-to-r from-background to-transparent" />
      <div className="pointer-events-none absolute inset-y-0 right-0 z-10 w-16 bg-gradient-to-l from-background to-transparent" />

      <div className="ticker-scroll flex w-max items-center gap-6 px-4">
        {duplicated.map((item, i) => {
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
                {formatPrice(item.price, locale)}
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
