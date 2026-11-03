"use client"

import { useMemo } from "react"
import Link from "next/link"
import { motion } from "framer-motion"
import { TrendingUp, TrendingDown, Coins, ArrowLeft, AlertTriangle, CalendarDays } from "lucide-react"
import { Card, CardContent } from "@/components/ui/card"
import { buttonVariants } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { PriceAlertCard } from "@/components/alerts/PriceAlertCard"
import { SaveItemButton } from "@/components/account/SaveItemButton"
import { PriceDisplay } from "@/components/price/PriceMovement"
import PriceHistoryChart from "@/components/charts/price-history-chart"
import { SharePriceImage } from "@/components/share/share-price-image"
import { useGoldPrices } from "@/hooks/use-gold"
import { useHydrated } from "@/hooks/use-hydration"
import { useLanguage } from "@/contexts/language-context"
import { parseTimestamp } from "@/lib/daily-report-core"
import type { CompareItem } from "@/lib/compare"
import { KARATS, COINS, type GoldPrice, type PriceHistory } from "@/types"

export default function ItemDetailClient({
  slug,
  initialItem,
  latestReportDate = null,
}: {
  slug: string
  initialItem: GoldPrice | null
  latestReportDate?: string | null
}) {
  const { data, isLoading, error } = useGoldPrices()
  const { lang, t } = useLanguage()
  const locale = lang === "ar" ? "ar-EG" : "en-US"

  // Live prices carry a server timestamp that is refreshed on every request, so
  // using them before hydration completes makes the HTML and the client render
  // disagree. Use the server-provided row for the hydration pass, then switch to
  // the live row after mount.
  const mounted = useHydrated()

  const item: GoldPrice | null =
    (mounted ? data?.prices.find((p) => p.karat === slug) : null) ?? initialItem

  const history: PriceHistory[] = useMemo(() => {
    const rows = ((mounted ? data?.priceHistory : undefined) ?? []).filter((h) => h.karat === slug)
    return rows.sort(
      (a, b) => (parseTimestamp(a.recorded_at) ?? 0) - (parseTimestamp(b.recorded_at) ?? 0)
    )
  }, [data, mounted, slug])

  const series = useMemo<CompareItem | null>(() => {
    const points = history
      .map((record) => ({
        t: parseTimestamp(record.recorded_at),
        v: Number(record.sell_price),
      }))
      .filter(
        (point): point is { t: number; v: number } =>
          point.t !== null && Number.isFinite(point.t) && point.v > 0
      )
      .sort((a, b) => a.t - b.t)
    if (points.length === 0 && !item) return null
    const updatedAt = item?.updated_at ? parseTimestamp(item.updated_at) : null
    const currentAt = updatedAt ?? points[points.length - 1]?.t ?? null
    return {
      id: `gold:${slug}`,
      kind: "gold",
      ref: slug,
      label_ar: item?.name_ar || slug,
      label_en: item?.name_en || slug,
      unit_ar: item?.unit === "coin" ? "للقطعة" : "للجرام",
      unit_en: item?.unit === "coin" ? "per coin" : "per gram",
      points,
      current:
        item && currentAt !== null ? { t: currentAt, v: Number(item.sell_price) } : null,
    }
  }, [history, item, slug])

  const latestTimestamp =
    item?.updated_at ??
    (history.length > 0 ? history[history.length - 1].recorded_at : null)

  const nameKey = `karat.${slug}`
  const translatedName = t(nameKey)
  const displayName =
    translatedName !== nameKey
      ? translatedName
      : lang === "ar"
        ? item?.name_ar || slug
        : item?.name_en || slug

  const karatInfo = KARATS.find((k) => k.karat === slug)
  const coinInfo = COINS.find((c) => c.karat === slug)
  const unitLabel = item?.unit === "coin" ? t("item.unitCoin") : t("item.unitGram")

  const change = item ? item.sell_price - item.buy_price : 0
  const changePercent =
    item && item.sell_price > 0 ? (change / item.sell_price) * 100 : 0

  if (!item && !isLoading && !error) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <Card className="bg-card">
          <CardContent className="flex flex-col items-center justify-center py-16">
            <AlertTriangle className="mb-4 size-12 text-red-400" />
            <p className="mb-1 font-medium text-red-400">{t("item.notFound")}</p>
            <p className="text-sm text-muted-foreground">{t("item.notFoundDesc")}</p>
            <Link href="/" className={buttonVariants({ variant: "outline", size: "sm", className: "mt-4" })}>
              <ArrowLeft className="size-4" />
              {t("item.back")}
            </Link>
          </CardContent>
        </Card>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        className="space-y-6"
      >
        <Link href="/" className={buttonVariants({ variant: "ghost", size: "sm", className: "-ml-2" })}>
          <ArrowLeft className="size-4" />
          {t("item.back")}
        </Link>

        {error ? (
          <Card className="bg-card">
            <CardContent className="flex flex-col items-center justify-center py-16">
              <AlertTriangle className="mb-4 size-12 text-red-400" />
              <p className="mb-2 font-medium text-red-400">{t("home.loadError")}</p>
              <p className="max-w-md text-center text-sm text-muted-foreground">
                {t("home.loadErrorDesc")}
              </p>
            </CardContent>
          </Card>
        ) : isLoading && !item ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <Card key={i} className="bg-card">
                <CardContent className="p-6">
                  <Skeleton className="h-8 w-32" />
                </CardContent>
              </Card>
            ))}
          </div>
        ) : (
          <>
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-3">
                <div className="flex size-10 items-center justify-center rounded-full bg-secondary">
                  <Coins className="size-5 text-[var(--apple-blue)]" />
                </div>
                <div>
                  <h1 className="text-[28px] leading-[1.1] font-semibold tracking-[-0.02em] text-foreground">{displayName}</h1>
                  <p className="text-sm text-muted-foreground">
                    {karatInfo
                      ? `${slug} • ${karatInfo.purity}% ${t("common.purity")}`
                      : coinInfo
                        ? `${slug} • ${t("item.weight")}: ${coinInfo.weight} ${t("item.unitGram")}`
                        : `${slug} • ${unitLabel}`}
                  </p>
                </div>
              </div>
              <div className="flex flex-col items-start gap-2 sm:items-end">
                <div className="flex flex-wrap items-center gap-2">
                  <SharePriceImage
                    prices={data?.prices ?? (item ? [item] : [])}
                    lastUpdate={data?.lastUpdate ?? item?.updated_at ?? null}
                    stale={data?.stale}
                    history={data?.priceHistory}
                    current={
                      item
                        ? {
                            id: `price-${slug}`,
                            kind: coinInfo ? "coin" : "karat",
                            label_ar: item.name_ar || displayName,
                            label_en: item.name_en || displayName,
                            href: `/item/${slug}`,
                            value: {
                              buy: Number(item.buy_price),
                              sell: Number(item.sell_price),
                              unit_ar: item.unit === "coin" ? "للقطعة" : "للجرام",
                              unit_en: item.unit === "coin" ? "per coin" : "per gram",
                              updatedAt: item.updated_at ?? null,
                              stale: data?.stale,
                            },
                            series: series?.points ?? [],
                          }
                        : undefined
                    }
                  />
                  <SaveItemButton
                    item={{
                      item_type: coinInfo ? "coin" : "karat",
                      item_key: slug,
                      label_ar: item?.name_ar || displayName,
                      label_en: item?.name_en || displayName,
                      href: `/item/${slug}`,
                    }}
                  />
                  {latestReportDate && (
                    <Link
                      href={`/news/gold/${encodeURIComponent(slug)}/${latestReportDate}`}
                      className={buttonVariants({ variant: "outline", size: "sm" })}
                    >
                      <CalendarDays className="size-4" />
                      {lang === "ar" ? "أحدث تقرير يومي" : "Latest daily report"}
                    </Link>
                  )}
                </div>
                {item && (
                  <p className="text-xs text-muted-foreground/70">
                    {t("home.lastUpdate")}:{" "}
                    {item.updated_at
                      ? new Date(item.updated_at).toLocaleString(locale)
                      : t("common.notAvailable")}
                  </p>
                )}
              </div>
            </div>

            {item && (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Card className="bg-card">
                  <CardContent className="p-5">
                    <p className="mb-1 text-xs text-muted-foreground">{t("home.buyPrice")}</p>
                    <p className="font-mono text-[28px] leading-[1.1] font-semibold tracking-[-0.02em] text-foreground">
                      <PriceDisplay value={item.buy_price} locale={locale} baseClass="text-foreground" />
                      <span className="mr-1 text-xs font-normal text-muted-foreground">
                        {t("common.currency")}
                      </span>
                    </p>
                  </CardContent>
                </Card>

                <Card className="bg-card">
                  <CardContent className="p-5">
                    <p className="mb-1 text-xs text-muted-foreground">{t("home.sellPrice")}</p>
                    <p className="font-mono text-[28px] leading-[1.1] font-semibold tracking-[-0.02em]">
                      <PriceDisplay value={item.sell_price} locale={locale} baseClass="text-[var(--apple-blue)]" />
                      <span className="mr-1 text-xs font-normal text-muted-foreground">
                        {t("common.currency")}
                      </span>
                    </p>
                  </CardContent>
                </Card>

                <Card className="bg-card">
                  <CardContent className="p-5">
                    <p className="mb-1 text-xs text-muted-foreground">
                      {t("home.priceDifference")}
                    </p>
                    <div className="flex items-center gap-1.5">
                      {change >= 0 ? (
                        <TrendingUp className="size-4 text-emerald-500" />
                      ) : (
                        <TrendingDown className="size-4 text-red-500" />
                      )}
                      <span
                        className={`font-mono text-[28px] leading-[1.1] font-semibold tracking-[-0.02em] ${
                          change >= 0 ? "text-emerald-500" : "text-red-500"
                        }`}
                      >
                        {change >= 0 ? "+" : ""}
                        {change.toLocaleString(locale, {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                        })}
                      </span>
                    </div>
                  </CardContent>
                </Card>

                <Card className="bg-card">
                  <CardContent className="p-5">
                    <p className="mb-1 text-xs text-muted-foreground">
                      {t("home.percentageDifference")}
                    </p>
                    <div className="flex items-center gap-1.5">
                      {change >= 0 ? (
                        <TrendingUp className="size-4 text-emerald-500" />
                      ) : (
                        <TrendingDown className="size-4 text-red-500" />
                      )}
                      <span
                        className={`font-mono text-[28px] leading-[1.1] font-semibold tracking-[-0.02em] ${
                          change >= 0 ? "text-emerald-500" : "text-red-500"
                        }`}
                      >
                        {change >= 0 ? "+" : ""}
                        {changePercent.toFixed(2)}%
                      </span>
                    </div>
                  </CardContent>
                </Card>
              </div>
            )}

            <Card className="bg-card overflow-hidden">
              <CardContent className="p-5">
                <h3 className="mb-4 text-sm font-semibold text-foreground">
                  {t("item.historyTitle")}
                </h3>
                {!series ? (
                  <p className="py-10 text-center text-sm text-muted-foreground">
                    {t("item.noHistory")}
                  </p>
                ) : (
                  <PriceHistoryChart
                    items={[series]}
                    defaultPeriod="30d"
                    height={320}
                    showStats
                    latestTimestamp={latestTimestamp}
                    emptyMessage={{
                      ar: "لا يوجد سجل أسعار لهذا العنصر بعد.",
                      en: "No recorded price history for this item yet.",
                    }}
                    note={{
                      ar: "نعرض سعر البيع المسجّل فعلياً لهذا العنصر فقط. لا يتم استبداله بعيار آخر ولا تعويض الأيام المفقودة.",
                      en: "Only this item's actually recorded sell price is shown. No other karat is substituted and missing days are not filled in.",
                    }}
                  />
                )}
              </CardContent>
            </Card>

            <PriceAlertCard defaultKarat={slug} />
          </>
        )}
      </motion.div>
    </div>
  )
}
