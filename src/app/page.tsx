"use client"

import { useMemo } from "react"
import Link from "next/link"
import { motion } from "framer-motion"
import { TrendingUp, TrendingDown, Coins, RefreshCw, AlertTriangle } from "lucide-react"
import toast from "react-hot-toast"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { useGoldPrices, useRefreshLivePrices } from "@/hooks/use-gold"
import { useSavedItems } from "@/hooks/use-personalization"
import { HomeInfoSections } from "@/components/home/HomeInfoSections"
import { HomeQuickTools } from "@/components/home/HomeQuickTools"
import { HomePriceSaveControls } from "@/components/home/home-price-save-controls"
import { Advertisements } from "@/components/ads/Advertisements"
import { PriceDisplay } from "@/components/price/PriceMovement"
import { KARATS } from "@/types"
import { useLanguage } from "@/contexts/language-context"
import { SharePriceImage } from "@/components/share/share-price-image"

export default function Home() {
  const { data, isLoading, error, isFetching } = useGoldPrices()
  const refreshLivePrices = useRefreshLivePrices()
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

  const handleRefresh = async () => {
    const result = await refreshLivePrices()
    if (!result.ok) {
      toast.error(lang === "ar" ? "تعذر تحديث الأسعار" : "Could not refresh prices")
    } else if (result.updated && !result.stale) {
      toast.success(lang === "ar" ? "تم تحديث الأسعار" : "Prices updated")
    } else if (result.stale) {
      toast(
        lang === "ar"
          ? "لا توجد أسعار أحدث الآن — نعرض آخر أسعار محفوظة."
          : "No newer prices right now — showing the last stored prices.",
        { icon: "⏳" }
      )
    } else {
      toast(lang === "ar" ? "الأسعار محدثة بالفعل" : "Prices are already up to date", { icon: "✓" })
    }
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        className="space-y-8"
      >
        {showAds && <Advertisements />}

        {showPrices && (
          <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex size-10 items-center justify-center rounded-xl bg-gold/10 shadow-[0_0_24px_-8px_var(--color-gold)]">
                <Coins className="size-5 text-gold" />
              </div>
              <div>
                <h1 className="text-gradient-gold text-2xl font-extrabold tracking-tight">{t("home.title")}</h1>
                <p className="text-sm text-muted-foreground">
                  {t("home.subtitle")}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <SharePriceImage prices={prices} lastUpdate={data?.lastUpdate} stale={data?.stale} history={data?.priceHistory} />
              <Button
                variant="outline"
                size="sm"
                onClick={() => handleRefresh()}
              >
                <RefreshCw className={`size-4 ${isFetching ? "animate-spin" : ""}`} />
                {t("common.refresh")}
              </Button>
            </div>
          </div>

        {error && !data ? (
          <Card className="glass">
            <CardContent className="flex flex-col items-center justify-center py-16">
              <AlertTriangle className="size-12 text-red-400 mb-4" />
              <p className="text-red-400 font-medium mb-2">{t("home.loadError")}</p>
              <p className="text-sm text-muted-foreground text-center max-w-md">
                {t("home.loadErrorDesc")}
              </p>
              <Button variant="outline" size="sm" className="mt-4" onClick={() => handleRefresh()}>
                <RefreshCw className="size-4" />
                {t("common.retry")}
              </Button>
            </CardContent>
          </Card>
        ) : isLoading ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <Card key={i} className="glass">
                <CardContent className="p-6">
                  <div className="space-y-3 animate-pulse">
                    <div className="h-4 w-24 rounded bg-muted" />
                    <div className="h-8 w-32 rounded bg-muted" />
                    <div className="flex gap-4">
                      <div className="h-4 w-20 rounded bg-muted" />
                      <div className="h-4 w-20 rounded bg-muted" />
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        ) : prices.length === 0 ? (
          <Card className="glass">
            <CardContent className="flex flex-col items-center justify-center py-16">
              <Coins className="size-12 text-muted-foreground/40 mb-4" />
              <p className="text-muted-foreground">{t("home.noPrices")}</p>
              <Button variant="outline" size="sm" className="mt-4" onClick={() => handleRefresh()}>
                <RefreshCw className="size-4" />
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
                const changePercent = price.sell_price > 0 ? ((change / price.sell_price) * 100) : 0
                const savedNameAr = karatInfo?.name_ar ?? price.name_ar
                const savedNameEn = karatInfo?.name_en ?? price.name_en
                return (
                  <motion.div
                    key={price.karat}
                    className="relative"
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: i * 0.05 }}
                  >
                    <Link href={`/item/${price.karat}`} className="block" aria-label={lang === "ar" ? savedNameAr : savedNameEn}>
                      <Card className="surface-premium elevate elevate-gold overflow-hidden">
                      <CardContent className="p-5">
                        <div className="flex items-center justify-between mb-3">
                          <div className="flex items-center gap-2">
                            <div className="flex size-8 items-center justify-center rounded-lg bg-gold/10">
                              <Coins className="size-4 text-gold" />
                            </div>
                            <div>
                              <p className="text-sm font-semibold text-foreground">
                                {lang === "ar" ? (karatInfo?.name_ar ?? price.name_ar) : (karatInfo?.name_en ?? price.name_en)}
                              </p>
                              <p className="text-xs text-muted-foreground">
                                {karatInfo
                                  ? `${price.karat} • ${karatInfo.purity}% ${t("common.purity")}`
                                  : price.karat}
                              </p>
                            </div>
                          </div>
                        </div>

                        <div className="space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="text-xs text-muted-foreground">{t("home.buyPrice")}</span>
                            <span className="font-mono text-lg font-bold text-foreground">
                              <PriceDisplay value={price.buy_price} locale={locale} baseClass="text-foreground" />
                              <span className="text-xs font-normal text-muted-foreground mr-1">{t("common.currency")}</span>
                            </span>
                          </div>
                          <div className="flex items-center justify-between">
                            <span className="text-xs text-muted-foreground">{t("home.sellPrice")}</span>
                            <span className="font-mono text-lg font-bold">
                              <PriceDisplay value={price.sell_price} locale={locale} baseClass="text-gold" />
                              <span className="text-xs font-normal text-muted-foreground mr-1">{t("common.currency")}</span>
                            </span>
                          </div>
                        </div>

                        <div className="mt-3 space-y-1 border-t border-border/50 pt-3">
                          <div className="flex items-center justify-between">
                            <span className="text-xs text-muted-foreground">{t("home.priceDifference")}</span>
                            <div className="flex items-center gap-1">
                              {change >= 0 ? (
                                <TrendingUp className="size-3 text-emerald-500" />
                              ) : (
                                <TrendingDown className="size-3 text-red-500" />
                              )}
                              <span
                                className={`font-mono text-xs font-semibold ${
                                  change >= 0 ? "text-emerald-500" : "text-red-500"
                                }`}
                              >
                                {change >= 0 ? "+" : ""}
                                {change.toFixed(2)}
                              </span>
                            </div>
                          </div>
                          <div className="flex items-center justify-between">
                            <span className="text-xs text-muted-foreground">{t("home.percentageDifference")}</span>
                            <div className="flex items-center gap-1">
                              {change >= 0 ? (
                                <TrendingUp className="size-3 text-emerald-500" />
                              ) : (
                                <TrendingDown className="size-3 text-red-500" />
                              )}
                              <span
                                className={`font-mono text-xs font-semibold ${
                                  change >= 0 ? "text-emerald-500" : "text-red-500"
                                }`}
                              >
                                {change >= 0 ? "+" : ""}
                                {changePercent.toFixed(2)}%
                              </span>
                            </div>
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
                    />
                  </motion.div>
                )
              })}
            </div>

            <Card className="glass overflow-hidden">
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <caption className="sr-only">
                      {t("home.title")} — {t("home.tableCaption")}
                    </caption>
                    <thead>
                      <tr className="border-b border-border/50 bg-muted/30">
                        <th className="px-4 py-3 text-start font-medium text-muted-foreground">{t("home.karat")}</th>
                        <th className="px-4 py-3 text-start font-medium text-muted-foreground">{t("common.purity")}</th>
                        <th className="px-4 py-3 text-start font-medium text-muted-foreground">{t("home.priceBuyEgp")}</th>
                        <th className="px-4 py-3 text-start font-medium text-muted-foreground">{t("home.priceSellEgp")}</th>
                        <th className="px-4 py-3 text-start font-medium text-muted-foreground">{t("home.spread")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {orderedPrices.map((price) => {
                        const karatInfo = KARATS.find((k) => k.karat === price.karat)
                        const spread = price.sell_price - price.buy_price
                        return (
                          <tr
                            key={price.karat}
                            className="border-b border-border/30 last:border-b-0 hover:bg-muted/20 transition-colors"
                          >
                            <td className="px-4 py-3 font-medium text-foreground">
                              {lang === "ar" ? price.name_ar : price.name_en}
                              <span className="text-xs text-muted-foreground mr-2">({price.karat})</span>
                            </td>
                            <td className="px-4 py-3 text-muted-foreground">
                              {karatInfo ? `${karatInfo.purity}%` : t("common.notAvailable")}
                            </td>
                            <td className="px-4 py-3 font-mono font-semibold text-foreground">
                              {price.buy_price.toLocaleString(locale)}
                            </td>
                            <td className="px-4 py-3 font-mono font-semibold text-gold">
                              {price.sell_price.toLocaleString(locale)}
                            </td>
                            <td className="px-4 py-3 font-mono text-muted-foreground">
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
          </>
        )}
          </>
        )}

        {showQuickTools && <HomeQuickTools />}

        {showInfoSections && <HomeInfoSections />}

        {showPrices && data?.lastUpdate && (
          <p className="flex items-center justify-center gap-2 text-center text-xs font-medium text-muted-foreground">
            <span
              aria-hidden
              className={`size-2 rounded-full ${
                isFetching ? "animate-pulse bg-gold" : "bg-emerald-500"
              }`}
            />
            {isFetching ? t("home.updating") : t("home.liveUpdated")}
            {!isFetching && `: ${new Date(data.lastUpdate).toLocaleString(locale)}`}
          </p>
        )}
      </motion.div>
    </div>
  )
}
