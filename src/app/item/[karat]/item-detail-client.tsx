"use client"

import { useMemo } from "react"
import Link from "next/link"
import { motion } from "framer-motion"
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from "recharts"
import { format } from "date-fns"
import { TrendingUp, TrendingDown, Coins, ArrowLeft, AlertTriangle } from "lucide-react"
import { Card, CardContent } from "@/components/ui/card"
import { buttonVariants } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { PriceAlertCard } from "@/components/alerts/PriceAlertCard"
import { SaveItemButton } from "@/components/account/SaveItemButton"
import { PriceDisplay } from "@/components/price/PriceMovement"
import { useGoldPrices } from "@/hooks/use-gold"
import { useLanguage } from "@/contexts/language-context"
import { KARATS, COINS, type GoldPrice, type PriceHistory } from "@/types"

const SELL_COLOR = "#FBBF24";
const BUY_COLOR = "#B45309";

interface TooltipPayloadItem {
  name?: string | number;
  value?: number | string;
}

function ItemTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: TooltipPayloadItem[];
  label?: string | number;
}) {
  const { lang, t } = useLanguage()
  if (!active || !payload || payload.length === 0) return null
  return (
    <div className="glass rounded-lg border border-border/60 px-3 py-2 text-xs">
      <p className="mb-1 font-medium text-muted-foreground">{String(label ?? "")}</p>
      {payload.map((entry) => (
        <p key={String(entry.name)} className="font-mono text-foreground">
          {String(entry.name) === "sell" ? t("home.sellPrice") : t("home.buyPrice")}:{" "}
          {Number(entry.value).toLocaleString(lang === "ar" ? "ar-EG" : "en-US")}
        </p>
      ))}
    </div>
  )
}

export default function ItemDetailClient({
  slug,
  initialItem,
}: {
  slug: string
  initialItem: GoldPrice | null
}) {
  const { data, isLoading, error } = useGoldPrices()
  const { lang, t } = useLanguage()
  const locale = lang === "ar" ? "ar-EG" : "en-US"

  const item: GoldPrice | null =
    data?.prices.find((p) => p.karat === slug) ?? initialItem

  const history: PriceHistory[] = useMemo(() => {
    const rows = (data?.priceHistory ?? []).filter((h) => h.karat === slug)
    return rows.sort(
      (a, b) => new Date(a.recorded_at).getTime() - new Date(b.recorded_at).getTime()
    )
  }, [data, slug])

  const chartData = useMemo(
    () =>
      history.map((h) => ({
        time: format(new Date(h.recorded_at), "dd/MM HH:mm"),
        sell: Number(h.sell_price),
        buy: Number(h.buy_price),
      })),
    [history]
  )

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
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <Card className="glass">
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
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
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
          <Card className="glass">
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
              <Card key={i} className="glass">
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
                <div className="flex size-10 items-center justify-center rounded-xl bg-gold/10">
                  <Coins className="size-5 text-gold" />
                </div>
                <div>
                  <h1 className="text-2xl font-bold text-foreground">{displayName}</h1>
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
                <SaveItemButton
                  item={{
                    item_type: coinInfo ? "coin" : "karat",
                    item_key: slug,
                    label_ar: item?.name_ar || displayName,
                    label_en: item?.name_en || displayName,
                    href: `/item/${slug}`,
                  }}
                />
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
                <Card className="glass">
                  <CardContent className="p-5">
                    <p className="mb-1 text-xs text-muted-foreground">{t("home.buyPrice")}</p>
                    <p className="font-mono text-2xl font-bold text-foreground">
                      <PriceDisplay value={item.buy_price} locale={locale} baseClass="text-foreground" />
                      <span className="mr-1 text-xs font-normal text-muted-foreground">
                        {t("common.currency")}
                      </span>
                    </p>
                  </CardContent>
                </Card>

                <Card className="glass">
                  <CardContent className="p-5">
                    <p className="mb-1 text-xs text-muted-foreground">{t("home.sellPrice")}</p>
                    <p className="font-mono text-2xl font-bold">
                      <PriceDisplay value={item.sell_price} locale={locale} baseClass="text-gold" />
                      <span className="mr-1 text-xs font-normal text-muted-foreground">
                        {t("common.currency")}
                      </span>
                    </p>
                  </CardContent>
                </Card>

                <Card className="glass">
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
                        className={`font-mono text-2xl font-bold ${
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

                <Card className="glass">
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
                        className={`font-mono text-2xl font-bold ${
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

            <Card className="glass overflow-hidden">
              <CardContent className="p-5">
                <h3 className="mb-4 text-sm font-bold text-foreground">
                  {t("item.historyTitle")}
                </h3>
                {chartData.length < 2 ? (
                  <p className="py-10 text-center text-sm text-muted-foreground">
                    {t("item.noHistory")}
                  </p>
                ) : (
                  <div className="h-64 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={chartData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                        <defs>
                          <linearGradient id="itemSellGradient" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor={SELL_COLOR} stopOpacity={0.3} />
                            <stop offset="95%" stopColor={SELL_COLOR} stopOpacity={0} />
                          </linearGradient>
                          <linearGradient id="itemBuyGradient" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor={BUY_COLOR} stopOpacity={0.2} />
                            <stop offset="95%" stopColor={BUY_COLOR} stopOpacity={0} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" opacity={0.3} />
                        <XAxis
                          dataKey="time"
                          tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <YAxis
                          domain={["auto", "auto"]}
                          tickFormatter={(v: number) => v.toLocaleString(locale)}
                          tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
                          axisLine={false}
                          tickLine={false}
                          width={60}
                        />
                        <Tooltip content={<ItemTooltip />} />
                        <Area
                          type="monotone"
                          dataKey="buy"
                          stroke={BUY_COLOR}
                          strokeWidth={2}
                          fill="url(#itemBuyGradient)"
                          dot={false}
                          connectNulls
                          animationDuration={300}
                        />
                        <Area
                          type="monotone"
                          dataKey="sell"
                          stroke={SELL_COLOR}
                          strokeWidth={2}
                          fill="url(#itemSellGradient)"
                          dot={false}
                          activeDot={{ r: 4, stroke: SELL_COLOR, strokeWidth: 2 }}
                          connectNulls
                          animationDuration={300}
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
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
