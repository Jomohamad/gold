"use client"

import { useEffect, useRef } from "react"
import toast from "react-hot-toast"
import { BellRing } from "lucide-react"
import { useGoldPrices } from "@/hooks/use-gold"
import { useLanguage } from "@/contexts/language-context"
import {
  loadAlerts,
  markTriggered,
  ALERTS_CHANGED_EVENT,
} from "@/lib/alerts-store"

export function PriceAlertWatcher() {
  const { data } = useGoldPrices()
  const { lang, t } = useLanguage()
  const dataRef = useRef(data)
  const langRef = useRef(lang)

  useEffect(() => {
    dataRef.current = data
  }, [data])

  useEffect(() => {
    langRef.current = lang
  }, [lang])

  useEffect(() => {
    const evaluate = () => {
      const pricesRows = dataRef.current?.prices
      if (!pricesRows || pricesRows.length === 0) return
      const currentLang = langRef.current
      const locale = currentLang === "ar" ? "ar-EG" : "en-US"
      for (const alert of loadAlerts()) {
        if (alert.triggeredAt) continue
        const row = pricesRows.find((p) => p.karat === alert.karat)
        if (!row) continue
        const currentPrice = row.sell_price
        const reached =
          alert.direction === "above"
            ? currentPrice >= alert.target
            : currentPrice <= alert.target
        if (!reached) continue

        markTriggered(alert.id)

        const nameKey = `karat.${alert.karat}`
        const translated = t(nameKey)
        const name =
          translated !== nameKey
            ? translated
            : currentLang === "ar"
              ? row.name_ar || alert.karat
              : row.name_en || alert.karat
        const body = t("alert.toastTitle")
        toast.custom(
          () => (
            <div className="bg-card flex w-full max-w-sm items-start gap-3 rounded-xl border border-[var(--apple-blue)]/40 p-4 ">
              <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-secondary">
                <BellRing className="size-4 text-[var(--apple-blue)]" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[var(--apple-blue)]">{body}</p>
                <p className="mt-1 text-xs text-foreground">
                  {name}:{" "}
                  <span className="font-mono font-semibold">
                    {currentPrice.toLocaleString(locale)}
                  </span>{" "}
                  ({t("alert.targetPrice")}:{" "}
                  <span className="font-mono font-semibold">
                    {alert.target.toLocaleString(locale)}
                  </span>
                  )
                </p>
              </div>
            </div>
          ),
          { duration: 10000 }
        )
      }
    }

    evaluate()
    window.addEventListener(ALERTS_CHANGED_EVENT, evaluate)
    return () => window.removeEventListener(ALERTS_CHANGED_EVENT, evaluate)
  }, [t])

  return null
}
