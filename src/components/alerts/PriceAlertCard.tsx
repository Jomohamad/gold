"use client"

import { useEffect, useState } from "react"
import toast from "react-hot-toast"
import { motion } from "framer-motion"
import { BellRing, ArrowUpRight, ArrowDownRight, X, RotateCcw, CheckCircle2 } from "lucide-react"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { useGoldPrices } from "@/hooks/use-gold"
import { useLanguage } from "@/contexts/language-context"
import {
  loadAlerts,
  addAlert,
  removeAlert,
  rearmAlert,
  ALERTS_CHANGED_EVENT,
  type StoredAlert,
} from "@/lib/alerts-store"

export function PriceAlertCard({ defaultKarat }: { defaultKarat?: string }) {
  const { data } = useGoldPrices()
  const { lang, t } = useLanguage()
  const locale = lang === "ar" ? "ar-EG" : "en-US"
  const prices = data?.prices ?? []

  const [karat, setKarat] = useState(defaultKarat ?? "")
  const [target, setTarget] = useState("")
  const [direction, setDirection] = useState<"above" | "below">("above")
  const [alerts, setAlerts] = useState<StoredAlert[]>([])

  useEffect(() => {
    const refresh = () => setAlerts(loadAlerts())
    refresh()
    window.addEventListener(ALERTS_CHANGED_EVENT, refresh)
    return () => window.removeEventListener(ALERTS_CHANGED_EVENT, refresh)
  }, [])

  const nameFor = (k: string) => {
    const key = `karat.${k}`
    const translated = t(key)
    if (translated !== key) return translated
    const row = prices.find((p) => p.karat === k)
    return (lang === "ar" ? row?.name_ar : row?.name_en) ?? k
  }

  const selectedRow = prices.find((p) => p.karat === karat)

  const handleSave = () => {
    const value = Number(target)
    if (!karat || !Number.isFinite(value) || value <= 0) {
      toast.error(t("alert.invalidTarget"))
      return
    }
    addAlert(karat, value, direction)
    setTarget("")
    toast.success(t("alert.saved"))
  }

  return (
    <Card className="bg-card">
      <CardContent className="p-5">
        <div className="flex items-center gap-2 mb-4">
          <div className="flex size-8 items-center justify-center rounded-full bg-secondary">
            <BellRing className="size-4 text-[var(--apple-blue)]" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-foreground">{t("alert.title")}</h3>
            <p className="text-xs text-muted-foreground">{t("alert.desc")}</p>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-1.5">
            <label className="text-xs text-muted-foreground">{t("alert.selectItem")}</label>
            <Select value={karat} onValueChange={(v) => v && setKarat(v)}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder={t("alert.selectItem")} />
              </SelectTrigger>
              <SelectContent>
                {prices.map((p) => (
                  <SelectItem key={p.karat} value={p.karat}>
                    {nameFor(p.karat)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs text-muted-foreground">{t("alert.targetPrice")}</label>
            <Input
              type="number"
              min="0"
              step="any"
              inputMode="decimal"
              value={target}
              onChange={(e) => setTarget(e.target.value)}
              placeholder={t("alert.targetPrice")}
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs text-muted-foreground">{t("alert.condition")}</label>
            <Select
              value={direction}
              onValueChange={(v) => v && setDirection(v as "above" | "below")}
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="above">
                  <span className="flex items-center gap-1.5">
                    <ArrowUpRight className="size-3.5 text-emerald-500" />
                    {t("alert.above")}
                  </span>
                </SelectItem>
                <SelectItem value="below">
                  <span className="flex items-center gap-1.5">
                    <ArrowDownRight className="size-3.5 text-red-500" />
                    {t("alert.below")}
                  </span>
                </SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        {selectedRow && (
          <p className="mt-2 text-xs text-muted-foreground">
            {t("alert.currentPrice")}:{" "}
            <span className="font-mono font-semibold text-foreground">
              {selectedRow.sell_price.toLocaleString(locale)}
            </span>{" "}
            <span className="text-[10px]">({t("common.currency")})</span>
          </p>
        )}

        <Button size="sm" className="mt-4 w-full sm:w-auto" onClick={handleSave}>
          <BellRing className="size-4" />
          {t("alert.save")}
        </Button>

        <p className="mt-3 text-[11px] text-muted-foreground/70">{t("alert.hint")}</p>

        {alerts.length > 0 && (
          <div className="mt-5 space-y-2 border-t border-border pt-4">
            <p className="text-xs font-semibold text-muted-foreground">{t("alert.yourAlerts")}</p>
            {alerts.map((a) => (
              <motion.div
                key={a.id}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/20 px-3 py-2"
              >
                <div className="flex min-w-0 items-center gap-2">
                  {a.direction === "above" ? (
                    <ArrowUpRight className="size-3.5 shrink-0 text-emerald-500" />
                  ) : (
                    <ArrowDownRight className="size-3.5 shrink-0 text-red-500" />
                  )}
                  <span className="truncate text-xs font-medium text-foreground">
                    {nameFor(a.karat)}
                  </span>
                  <span className="font-mono text-xs font-semibold text-[var(--apple-blue)]">
                    {a.target.toLocaleString(locale)}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  {a.triggeredAt ? (
                    <>
                      <Badge variant="outline" className="gap-1 text-[10px]">
                        <CheckCircle2 className="size-3 text-emerald-500" />
                        {t("alert.triggeredAt")}{" "}
                        {new Date(a.triggeredAt).toLocaleTimeString(locale, {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </Badge>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-7"
                        aria-label={t("alert.rearm")}
                        onClick={() => rearmAlert(a.id)}
                      >
                        <RotateCcw className="size-3.5" />
                      </Button>
                    </>
                  ) : (
                    <Badge variant="outline" className="text-[10px]">
                      {t("alert.statusActive")}
                    </Badge>
                  )}
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-7"
                    aria-label={t("a11y.removeAlert")}
                    onClick={() => {
                      removeAlert(a.id)
                      toast.success(t("alert.removed"))
                    }}
                  >
                    <X className="size-3.5" />
                  </Button>
                </div>
              </motion.div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  )
}
