"use client"

import { useMemo, useState } from "react"
import Link from "next/link"
import { useQuery } from "@tanstack/react-query"
import { motion } from "framer-motion"
import { TrendingUp, TrendingDown, Coins, RefreshCw, AlertTriangle } from "lucide-react"
import toast from "react-hot-toast"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { useGoldPrices, useRefreshLivePrices, type PricesApiResponse } from "@/hooks/use-gold"
import { useSavedItems } from "@/hooks/use-personalization"
import { HomeInfoSections } from "@/components/home/HomeInfoSections"
import { HomeQuickTools } from "@/components/home/HomeQuickTools"
import { HomePriceSaveControls } from "@/components/home/home-price-save-controls"
import { Advertisements } from "@/components/ads/Advertisements"
import { PriceDisplay } from "@/components/price/PriceMovement"
import { CURRENCIES, KARATS } from "@/types"
import { useLanguage } from "@/contexts/language-context"
import { SharePriceImage, type ShareTarget } from "@/components/share/share-price-image"
import { priceDirection, signedNumber } from "@/lib/price-direction"
import { parseTimestamp } from "@/lib/daily-report-core"

interface HomeCurrencyRates {
  rates?: Record<string, number>
  fetchedAt?: string
  source?: string
}

/**
 * The homepage body.
 *
 * `initialPrices` is the payload the server render already computed, so the
 * first paint shows real prices instead of the loading skeleton that used to
 * sit there while the browser waited for JS to load and `/api/prices` to
 * answer. The React Query result still wins as soon as it resolves, so the
 * live refresh cadence is unchanged.
 */
export default function Home({ initialPrices }: { initialPrices?: PricesApiResponse | null }) {
  const query = useGoldPrices()
  const data = query.data ?? initialPrices ?? undefined
  // With a server payload there is nothing to wait for: only visitors whose
  // server render failed (initialPrices === null) ever see the skeleton.
  const isLoading = query.isLoading && !initialPrices
  const error = query.error
  const refreshLivePrices = useRefreshLivePrices()
  const [isRefreshing, setIsRefreshing] = useState(false)
  const { lang, t } = useLanguage()
  const prices = useMemo(() => data?.prices ?? [], [data?.prices])
  const { pinned: pinnedItems } = useSavedItems()
  const pinnedKeys = useMemo(
    () =>
      new Set(
        pinnedItems
          .filter((item) => item.item_type === "karat" || item.item_type === "coin")
          .map((item) => item.item_key)
      ),
    [pinnedItems]
  )
  const orderedPrices = useMemo(
    () =>
      [...prices].sort(
        (a, b) => Number(pinnedKeys.has(b.karat)) - Number(pinnedKeys.has(a.karat))
      ),
    [prices, pinnedKeys]
  )
  const locale = lang === "ar" ? "ar-EG" : "en-US"
  const s = data?.settings
  const showAds = (s?.home_show_ads ?? "1") !== "0"
  const showPrices = (s?.home_show_prices ?? "1") !== "0"
  const showQuickTools = (s?.home_show_quick_tools ?? "1") !== "0"
  const showInfoSections = (s?.home_show_info_sections ?? "1") !== "0"

  // The homepage share dialog also offers every supported currency, so the
  // full-site share is not limited to the gold cards rendered below. Failure
  // is silent: the dialog simply keeps the gold targets.
  const { data: currencyData } = useQuery({
    queryKey: ["currency", "home-share"],
    queryFn: async (): Promise<HomeCurrencyRates | null> => {
      try {
        const response = await fetch("/api/currency", { cache: "no-store" })
        if (!response.ok) return null
        return (await response.json()) as HomeCurrencyRates
      } catch {
        return null
      }
    },
    staleTime: 5 * 60 * 1000,
    retry: false,
  })

  const currencyTargets = useMemo<ShareTarget[]>(() => {
    const rates = currencyData?.rates
    if (!rates) return []
    return CURRENCIES.flatMap((currency) => {
      const rate = rates[currency.code.toLowerCase()]
      if (typeof rate !== "number" || !Number.isFinite(rate) || rate <= 0) return []
      return [
        {
          id: `currency-${currency.code}`,
          kind: "currency" as const,
          label_ar: `${currency.name_ar} (${currency.code})`,
          label_en: `${currency.name_en} (${currency.code})`,
          href: `/currency/${currency.code}`,
          value: {
            sell: rate,
            unit_ar: `1 دولار أمريكي = ${rate} ${currency.code}`,
            unit_en: `1 USD = ${rate} ${currency.code}`,
            suffix_ar: currency.code,
            suffix_en: currency.code,
            updatedAt: currencyData?.fetchedAt ?? null,
            stale: currencyData?.source === "stale",
          },
        },
      ]
    })
  }, [currencyData])

  const handleRefresh = async () => {
    if (isRefreshing) return
    setIsRefreshing(true)
    try {
      const result = await refreshLivePrices()
      if (!result.ok) {
        toast.error(lang === "ar" ? "تعذر التحقق من الأسعار" : "Could not check prices")
      } else if (result.outcome === "updated") {
        toast.success(lang === "ar" ? "تم تحديث السعر المخزن" : "Stored price updated")
      } else if (result.outcome === "unchanged") {
        toast(
          lang === "ar"
            ? "لا توجد أسعار أحدث الآن — نعرض آخر سعر محفوظ."
            : "No newer prices right now — showing the last stored price.",
          { icon: "⏳" }
        )
      } else if (result.outcome === "stale") {
        toast(
          lang === "ar"
            ? "تعذر تحديث السعر الآن — نعرض آخر سعر صالح محفوظ."
            : "Could not refresh the price now — showing the last valid stored price.",
          { icon: "⚠️" }
        )
      }
    } finally {
      setIsRefreshing(false)
    }
  }

  const observedAt =
    data?.freshness?.lastObservedAt ?? data?.freshness?.lastSuccessfulCollectionAt ?? data?.lastUpdate ?? null
  const checkedAt = data?.freshness?.checkedAt ?? null
  const isStale = data?.stale === true

  return (
    <div className="flex flex-col">
      {/* Gallery hero: generous white space, a single editorial claim and quiet
          pill controls. The product (the live price board) carries the page. */}
      <section className="border-b border-border bg-background">
        <div className="mx-auto flex max-w-4xl flex-col items-center px-4 py-16 text-center sm:px-6 sm:py-20 lg:py-24">
          <motion.p
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4 }}
            className="type-kicker mb-5"
          >
            {lang === "ar" ? "أسعار لحظية من السوق المصري" : "Live prices from the Egyptian market"}
          </motion.p>
          <motion.h1
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.05 }}
            className="type-hero max-w-3xl text-foreground"
          >
            {t("home.title")}
          </motion.h1>
          <motion.p
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.1 }}
            className="mt-5 max-w-xl text-[19px] leading-[1.42] tracking-[-0.02em] text-muted-foreground"
          >
            {t("home.subtitle")}
          </motion.p>

          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.15 }}
            className="mt-8 flex flex-wrap items-center justify-center gap-3"
          >
            <SharePriceImage
              prices={prices}
              lastUpdate={data?.lastUpdate}
              stale={data?.stale}
              history={data?.priceHistory}
              currencyTargets={currencyTargets}
            />
            <Button
              variant="outline"
              size="sm"
              onClick={() => handleRefresh()}
              disabled={isRefreshing}
              aria-busy={isRefreshing}
            >
              <RefreshCw className={`size-4 ${isRefreshing ? "animate-spin" : ""}`} />
              {isRefreshing ? t("home.checking") : t("common.refresh")}
            </Button>
          </motion.div>

          {showPrices && data && (
            <div className="mt-6 space-y-1 text-center">
              <p
                className="flex items-center justify-center gap-2 text-[12px] font-medium text-muted-foreground"
                aria-live="polite"
              >
                <span
                  aria-hidden
                  className={`size-1.5 rounded-full ${
                    isRefreshing
                      ? "animate-pulse bg-[var(--apple-pricing-blue)]"
                      : isStale
                        ? "bg-amber-500"
                        : "bg-emerald-500"
                  }`}
                />
                {isRefreshing
                  ? t("home.checking")
                  : isStale
                    ? t("home.staleNotice")
                    : t("home.lastObserved")}
                {!isRefreshing && observedAt && `: ${new Date(observedAt).toLocaleString(locale)}`}
              </p>
              {!isRefreshing && checkedAt && (
                <p className="text-[11px] text-muted-foreground/80" dir={lang === "ar" ? "rtl" : "ltr"}>
                  {t("home.lastChecked")}: {new Date(checkedAt).toLocaleString(locale)}
                </p>
              )}
            </div>
          )}
        </div>
      </section>

      <div className="mx-auto w-full max-w-7xl px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
          className="space-y-16"
        >
          {showAds && <Advertisements />}

          {showPrices && (
            <section aria-labelledby="live-prices-heading" className="space-y-6">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h2
                    id="live-prices-heading"
                    className="text-[28px] leading-[1.1] font-semibold tracking-[-0.02em] text-foreground"
                  >
                    {lang === "ar" ? "أسعار الذهب الآن" : "Gold prices right now"}
                  </h2>
                  <p className="mt-1 text-[14px] text-muted-foreground">
                    {lang === "ar"
                      ? "شراء وبيع الجرام بالجنيه المصري"
                      : "Buy and sell per gram in Egyptian pounds"}
                  </p>
                </div>
              </div>

              {error && !data ? (
                <Card className="bg-card">
                  <CardContent className="flex flex-col items-center justify-center py-16">
                    <AlertTriangle className="mb-4 size-10 text-[var(--apple-launch-orange)]" />
                    <p className="mb-2 font-medium text-foreground">{t("home.loadError")}</p>
                    <p className="max-w-md text-center text-[14px] text-muted-foreground">
                      {t("home.loadErrorDesc")}
                    </p>
                    <Button
                      variant="outline"
                      size="sm"
                      className="mt-4"
                      onClick={() => handleRefresh()}
                      disabled={isRefreshing}
                    >
                      <RefreshCw className={`size-4 ${isRefreshing ? "animate-spin" : ""}`} />
                      {t("common.retry")}
                    </Button>
                  </CardContent>
                </Card>
              ) : isLoading ? (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {Array.from({ length: 6 }).map((_, i) => (
                    <Card key={i} className="bg-card">
                      <CardContent>
                        <div className="animate-pulse space-y-3">
                          <div className="h-4 w-24 rounded-full bg-secondary" />
                          <div className="h-8 w-32 rounded-full bg-secondary" />
                          <div className="flex gap-4">
                            <div className="h-4 w-20 rounded-full bg-secondary" />
                            <div className="h-4 w-20 rounded-full bg-secondary" />
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              ) : prices.length === 0 ? (
                <Card className="bg-card">
                  <CardContent className="flex flex-col items-center justify-center py-16">
                    <Coins className="mb-4 size-10 text-muted-foreground/40" />
                    <p className="text-muted-foreground">{t("home.noPrices")}</p>
                    <Button
                      variant="outline"
                      size="sm"
                      className="mt-4"
                      onClick={() => handleRefresh()}
                      disabled={isRefreshing}
                    >
                      <RefreshCw className={`size-4 ${isRefreshing ? "animate-spin" : ""}`} />
                      {t("common.refresh")}
                    </Button>
                  </CardContent>
                </Card>
              ) : (
                <>
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {orderedPrices.map((price, i) => {
                      const karatInfo = KARATS.find((k) => k.karat === price.karat)
                      const change = price.sell_price - price.buy_price
                      const changePercent =
                        price.sell_price > 0 ? (change / price.sell_price) * 100 : 0
                      const changeDir = priceDirection(change)
                      const changeClass =
                        changeDir === "up"
                          ? "text-emerald-600"
                          : changeDir === "down"
                            ? "text-red-600"
                            : "text-muted-foreground"
                      const savedNameAr = karatInfo?.name_ar ?? price.name_ar
                      const savedNameEn = karatInfo?.name_en ?? price.name_en
                      const isCoin = price.unit === "coin"
                      const shareTarget: ShareTarget = {
                        id: `price-${price.karat}`,
                        kind: isCoin ? "coin" : "karat",
                        label_ar: savedNameAr,
                        label_en: savedNameEn,
                        href: `/item/${price.karat}`,
                        value: {
                          buy: price.buy_price,
                          sell: price.sell_price,
                          unit_ar: isCoin ? "للقطعة" : "للجرام",
                          unit_en: isCoin ? "per coin" : "per gram",
                          updatedAt:
                            price.updated_at ??
                            data?.freshness?.lastObservedAt ??
                            data?.lastUpdate ??
                            null,
                          stale: data?.stale,
                        },
                        series: (data?.priceHistory ?? [])
                          .filter((row) => row.karat === price.karat)
                          .map((row) => ({
                            t: parseTimestamp(row.recorded_at) ?? NaN,
                            v: Number(row.sell_price),
                          }))
                          .filter(
                            (point) =>
                              Number.isFinite(point.t) &&
                              Number.isFinite(point.v) &&
                              point.v > 0
                          )
                          .sort((a, b) => a.t - b.t),
                      }
                      return (
                        <motion.div
                          key={price.karat}
                          className="relative"
                          initial={{ opacity: 0, y: 16 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ delay: i * 0.04 }}
                        >
                          <Link
                            href={`/item/${price.karat}`}
                            className="block"
                            aria-label={lang === "ar" ? savedNameAr : savedNameEn}
                          >
                            <Card className="h-full bg-card ring-1 ring-border transition-colors hover:ring-[var(--apple-steel)]">
                              <CardContent className="flex h-full flex-col">
                                <div className="flex items-start justify-between gap-3">
                                  <div className="flex items-center gap-3">
                                    <div className="flex size-10 items-center justify-center rounded-full bg-secondary">
                                      <Coins className="size-4 text-[var(--apple-blue)]" />
                                    </div>
                                    <div>
                                      <p className="text-[17px] leading-tight font-semibold tracking-[-0.02em] text-foreground">
                                        {lang === "ar"
                                          ? karatInfo?.name_ar ?? price.name_ar
                                          : karatInfo?.name_en ?? price.name_en}
                                      </p>
                                      <p className="mt-0.5 text-[12px] text-muted-foreground">
                                        {karatInfo
                                          ? `${price.karat} · ${karatInfo.purity}% ${t("common.purity")}`
                                          : price.karat}
                                      </p>
                                    </div>
                                  </div>
                                </div>

                                <div className="mt-6 space-y-3">
                                  <div className="flex items-end justify-between gap-3">
                                    <span className="text-[13px] text-muted-foreground">
                                      {t("home.buyPrice")}
                                    </span>
                                    <span className="font-mono text-[21px] leading-none font-semibold tabular-nums text-foreground">
                                      <PriceDisplay
                                        value={price.buy_price}
                                        locale={locale}
                                        baseClass="text-foreground"
                                      />
                                    </span>
                                  </div>
                                  <div className="flex items-end justify-between gap-3">
                                    <span className="text-[13px] text-muted-foreground">
                                      {t("home.sellPrice")}
                                    </span>
                                    <span className="font-mono text-[21px] leading-none font-semibold tabular-nums">
                                      <PriceDisplay
                                        value={price.sell_price}
                                        locale={locale}
                                        baseClass="text-[var(--apple-blue)]"
                                      />
                                    </span>
                                  </div>
                                </div>

                                <div className="mt-auto space-y-2 border-t border-border pt-4">
                                  <div className="flex items-center justify-between">
                                    <span className="text-[12px] text-muted-foreground">
                                      {t("home.priceDifference")}
                                    </span>
                                    <div className="flex items-center gap-1">
                                      {changeDir === "up" ? (
                                        <TrendingUp className="size-3 text-emerald-600" />
                                      ) : changeDir === "down" ? (
                                        <TrendingDown className="size-3 text-red-600" />
                                      ) : null}
                                      <span
                                        className={`font-mono text-[12px] font-semibold tabular-nums ${changeClass}`}
                                      >
                                        {signedNumber(change)}
                                        {change.toFixed(2)}
                                      </span>
                                    </div>
                                  </div>
                                  <div className="flex items-center justify-between">
                                    <span className="text-[12px] text-muted-foreground">
                                      {t("home.percentageDifference")}
                                    </span>
                                    <span
                                      className={`font-mono text-[12px] font-semibold tabular-nums ${changeClass}`}
                                    >
                                      {signedNumber(change)}
                                      {changePercent.toFixed(2)}%
                                    </span>
                                  </div>
                                </div>
                              </CardContent>
                            </Card>
                          </Link>
                          <HomePriceSaveControls
                            item={{
                              item_type: price.unit === "coin" ? "coin" : "karat",
                              item_key: price.karat,
                              label_ar: savedNameAr,
                              label_en: savedNameEn,
                              href: `/item/${price.karat}`,
                            }}
                            shareTarget={shareTarget}
                          />
                        </motion.div>
                      )
                    })}
                  </div>

                  {/* The table repeats the cards for scanning and printing; it
                      sits on the Studio Mist band like a reference feature row. */}
                  <div className="rounded-[28px] bg-[var(--apple-studio-mist)] p-4 sm:p-6">
                    <Card className="overflow-hidden bg-card">
                      <CardContent className="p-0">
                        <div className="overflow-x-auto">
                          <table className="w-full text-sm">
                            <caption className="sr-only">
                              {t("home.title")} — {t("home.tableCaption")}
                            </caption>
                            <thead>
                              <tr className="border-b border-border">
                                <th className="px-5 py-3.5 text-start text-[12px] font-medium text-muted-foreground">
                                  {t("home.karat")}
                                </th>
                                <th className="px-5 py-3.5 text-start text-[12px] font-medium text-muted-foreground">
                                  {t("common.purity")}
                                </th>
                                <th className="px-5 py-3.5 text-start text-[12px] font-medium text-muted-foreground">
                                  {t("home.priceBuyEgp")}
                                </th>
                                <th className="px-5 py-3.5 text-start text-[12px] font-medium text-muted-foreground">
                                  {t("home.priceSellEgp")}
                                </th>
                                <th className="px-5 py-3.5 text-start text-[12px] font-medium text-muted-foreground">
                                  {t("home.spread")}
                                </th>
                              </tr>
                            </thead>
                            <tbody>
                              {orderedPrices.map((price) => {
                                const karatInfo = KARATS.find((k) => k.karat === price.karat)
                                const spread = price.sell_price - price.buy_price
                                return (
                                  <tr
                                    key={price.karat}
                                    className="border-b border-border transition-colors last:border-b-0 hover:bg-secondary/60"
                                  >
                                    <td className="px-5 py-3.5 font-medium text-foreground">
                                      {lang === "ar" ? price.name_ar : price.name_en}
                                      <span className="ms-2 text-[12px] text-muted-foreground">
                                        ({price.karat})
                                      </span>
                                    </td>
                                    <td className="px-5 py-3.5 text-muted-foreground">
                                      {karatInfo ? `${karatInfo.purity}%` : t("common.notAvailable")}
                                    </td>
                                    <td className="px-5 py-3.5 font-mono font-semibold tabular-nums text-foreground">
                                      {price.buy_price.toLocaleString(locale)}
                                    </td>
                                    <td className="px-5 py-3.5 font-mono font-semibold tabular-nums text-[var(--apple-blue)]">
                                      {price.sell_price.toLocaleString(locale)}
                                    </td>
                                    <td className="px-5 py-3.5 font-mono tabular-nums text-muted-foreground">
                                      {spread.toLocaleString(locale)}
                                    </td>
                                  </tr>
                                )
                              })}
                            </tbody>
                          </table>
                        </div>
                      </CardContent>
                    </Card>
                  </div>
                </>
              )}
            </section>
          )}

          {showQuickTools && <HomeQuickTools />}

          {showInfoSections && <HomeInfoSections />}
        </motion.div>
      </div>
    </div>
  )
}
