"use client"

import { useState, useEffect } from "react"
import { TrendingUp, TrendingDown } from "lucide-react"
import { cn } from "@/lib/utils"
import { useGoldPrices } from "@/hooks/use-gold"
import { useLanguage } from "@/contexts/language-context"
import { PriceDisplay } from "@/components/price/PriceMovement"
import { isTickerHidden } from "@/lib/settings-utils"

interface TickerItem {
  id: string
  text: string
  price?: number
  change?: number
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

  const settings = data?.settings ?? {}
  const locale = lang === "ar" ? "ar-EG" : "en-US"

  const rawSpeed = Number(settings.ticker_speed_value)
  const speed = Number.isFinite(rawSpeed) ? Math.min(120, Math.max(2, rawSpeed)) : 30

  const mode = settings.ticker_content_mode ?? "prices"
  const customText = settings.ticker_custom_text?.trim() ?? ""
  const effectiveMode = mode === "custom" && !customText ? "prices" : mode

  const pricesData = data?.prices ?? []

  let items: TickerItem[] = []
  if (effectiveMode === "custom") {
    items = Array.from({ length: 6 }, (_, i) => ({ id: `custom-${i}`, text: customText }))
  } else {
    items = pricesData.map((p) => ({
      id: p.karat,
      text: lang === "ar" ? p.name_ar : p.name_en,
      price: p.sell_price,
      change: p.sell_price - p.buy_price,
    }))
    if (effectiveMode === "both" && customText) {
      items.unshift({ id: "custom-text", text: customText })
    }
  }

  if (items.length === 0 || isTickerHidden(settings)) return null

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

      <div
        className="ticker-scroll flex w-max items-center gap-6 px-4"
        style={{ animationDuration: `${speed}s` }}
      >
        {duplicated.map((item, i) => (
          <div key={`${item.id}-${i}`} className="flex items-center gap-2 text-xs">
            <span className="font-medium text-muted-foreground">
              {item.text}
            </span>
            {item.price !== undefined && item.change !== undefined && (
              <>
                <span className="font-semibold text-foreground">
                  <PriceDisplay value={item.price} locale={locale} />
                </span>
                <span
                  className={cn(
                    "flex items-center gap-0.5 font-medium",
                    item.change >= 0 ? "text-emerald-500" : "text-red-500"
                  )}
                >
                  {item.change >= 0 ? (
                    <TrendingUp className="size-3" />
                  ) : (
                    <TrendingDown className="size-3" />
                  )}
                  {item.change >= 0 ? "+" : ""}
                  {item.change.toFixed(2)}
                </span>
              </>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}
