"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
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
import { ar as arLocale } from "date-fns/locale"
import { ArrowLeft, RefreshCw, AlertTriangle, Globe, CalendarDays } from "lucide-react"
import { Card, CardContent } from "@/components/ui/card"
import { Button, buttonVariants } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { SaveItemButton } from "@/components/account/SaveItemButton"
import { SharePriceImage } from "@/components/share/share-price-image"
import { useLanguage } from "@/contexts/language-context"
import { priceDirection, signedNumber } from "@/lib/price-direction"
import { CURRENCIES } from "@/types"

const HISTORY_DAYS = 30

// Live rates and daily history both come from our server-side proxy, which
// caches upstream responses. The page previously fetched the CDN directly, once
// for live rates and once per historical day (30 requests per visit).
const RATES_ENDPOINT = "/api/currency"
const HISTORY_ENDPOINT = `/api/currency?history=${HISTORY_DAYS}`

const GOLD = "#0071e3"

function getRateFromRatesMap(rates: unknown, code: string): number | null {
  if (!rates || typeof rates !== "object") return null
  const v = (rates as Record<string, unknown>)[code.toLowerCase()]
  return typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null
}

interface LiveRates {
  rates: Record<string, number>
  date: string
}

interface HistoryPoint {
  date: string
  label: string
  value: number
}

interface TooltipItem {
  value?: number | string
}

interface ChartTooltipProps {
  active?: boolean
  payload?: TooltipItem[]
  label?: string | number
}

function ChartTooltip({ active, payload, label }: ChartTooltipProps) {
  if (!active || !payload || payload.length === 0) return null
  return (
    <div className="bg-card rounded-lg border border-border px-3 py-2 text-xs">
      <p className="font-medium text-muted-foreground">{String(label ?? "")}</p>
      <p className="font-mono text-[var(--apple-blue)]">
        {Number(payload[0].value).toLocaleString("en-US", { maximumFractionDigits: 6 })}
      </p>
    </div>
  )
}

export default function CurrencyDetailClient({
  entry,
}: {
  entry: (typeof CURRENCIES)[number] | null
}) {
  const { lang, t } = useLanguage()
  const locale = lang === "ar" ? "ar-EG" : "en-US"
  const dateLocale = lang === "ar" ? arLocale : undefined

  const code = entry?.code ?? ""

  const [live, setLive] = useState<LiveRates | null>(null)
  const [history, setHistory] = useState<HistoryPoint[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [historyLoading, setHistoryLoading] = useState(true)
  const [error, setError] = useState(false)

const fetchLive = useCallback(async () => {
    try {
      const res = await fetch(RATES_ENDPOINT, { cache: "no-store" })
      if (!res.ok) throw new Error(`rates request failed: ${res.status}`)

      const json = (await res.json()) as {
        rates?: Record<string, number>
        date?: string
      }
      if (!json?.rates || typeof json.rates !== "object") {
        throw new Error("rates payload missing 'rates' map")
      }

      setLive({ rates: json.rates, date: json.date ?? "" })
      setError(false)
    } catch (err) {
      console.error("[currency] failed to load live rates:", err)
      setError(true)
    }
  }, [])

  const fetchHistory = useCallback(async () => {
    try {
      const res = await fetch(HISTORY_ENDPOINT, { cache: "no-store" })
      if (!res.ok) throw new Error(`history request failed: ${res.status}`)

      const json = (await res.json()) as {
        points?: { date?: string; rates?: Record<string, number> }[]
      }
      const rawPoints = Array.isArray(json?.points) ? json.points : []

      const points: HistoryPoint[] = []
      for (const point of rawPoints) {
        const date = typeof point?.date === "string" ? point.date : ""
        if (!date) continue
        const value = getRateFromRatesMap(point.rates, code)
        if (value === null) continue
        points.push({
          date,
          label: format(new Date(date), "dd MMM", { locale: dateLocale }),
          value,
        })
      }
      points.sort((a, b) => a.date.localeCompare(b.date))
      setHistory(points)
    } catch (err) {
      console.error("[currency] failed to load history:", err)
      setHistory([])
    } finally {
      setHistoryLoading(false)
    }
  }, [code, dateLocale])

  const reload = useCallback(() => {
    setIsLoading(true)
    setHistoryLoading(true)
    void fetchLive().finally(() => setIsLoading(false))
    void fetchHistory()
  }, [fetchLive, fetchHistory])

  useEffect(() => {
    const id = setTimeout(() => {
      void fetchLive().finally(() => setIsLoading(false))
      void fetchHistory()
    }, 0)
    return () => clearTimeout(id)
  }, [fetchLive, fetchHistory])

  const rate = useMemo(
    () => (live ? getRateFromRatesMap(live.rates, code) : null),
    [live, code]
  )
  const liveDate = live?.date ?? ""

  const comparison = useMemo(
    () =>
      CURRENCIES.filter((c) => c.code !== code).map((c) => {
        const v = live ? getRateFromRatesMap(live.rates, c.code) : null
        return {
          code: c.code,
          label: lang === "ar" ? c.name_ar : c.name_en,
          symbol: c.symbol,
          value: v,
        }
      }),
    [live, code, lang]
  )

  const shareSeries = useMemo(
    () =>
      history
        .map((point) => ({
          t: Date.parse(`${point.date}T12:00:00.000Z`),
          v: Number(point.value),
        }))
        .filter((point) => Number.isFinite(point.t) && Number.isFinite(point.v) && point.v > 0),
    [history]
  )

  const changeInfo = useMemo(() => {    if (history.length < 2) return null
    const first = history[0].value
    const last = history[history.length - 1].value
    const abs = last - first
    const pct = first > 0 ? (abs / first) * 100 : 0
    return { first, last, abs, pct }
  }, [history])

  const displayName = entry ? (lang === "ar" ? entry.name_ar : entry.name_en) : code

  if (!entry) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <Card className="bg-card">
          <CardContent className="flex flex-col items-center justify-center py-16">
            <AlertTriangle className="mb-4 size-12 text-red-400" />
            <p className="mb-1 font-medium text-red-400">{t("currency.detail.notFound")}</p>
            <p className="text-sm text-muted-foreground">{t("currency.detail.notFoundDesc")}</p>
            <Link
              href="/currency"
              className={buttonVariants({ variant: "outline", size: "sm", className: "mt-4" })}
            >
              <ArrowLeft className="size-4" />
              {t("currency.detail.back")}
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
        className="space-y-8"
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <Link
              href="/currency"
              className="mb-3 inline-flex items-center gap-1 text-xs text-muted-foreground transition-colors hover:text-[var(--apple-blue)]"
            >
              <ArrowLeft className="size-3.5" />
              {t("currency.detail.back")}
            </Link>
            <div className="flex items-center gap-3">
              <div className="flex size-10 items-center justify-center rounded-full bg-secondary">
                <Globe className="size-5 text-[var(--apple-blue)]" />
              </div>
              <div>
                <h1 className="flex items-center gap-3 text-[28px] leading-[1.1] font-semibold tracking-[-0.02em] text-foreground">
                  {displayName}
                  <span className="rounded-md bg-secondary px-2 py-0.5 font-mono text-sm font-semibold text-[var(--apple-blue)]">
                    {entry?.code ?? code}
                  </span>
                </h1>
                <p className="text-sm text-muted-foreground">{t("currency.detail.subtitle")}</p>
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <SharePriceImage
              prices={[]}
              lastUpdate={liveDate || null}
              current={
                entry
                  ? {
                      id: `currency-${entry.code}`,
                      kind: "currency",
                      label_ar: `${entry.name_ar} (${entry.code})`,
                      label_en: `${entry.name_en} (${entry.code})`,
                      href: `/currency/${entry.code}`,
                      value: {
                        sell: rate ?? undefined,
                        unit_ar:
                          rate !== null
                            ? `1 دولار أمريكي = ${rate.toLocaleString(locale, {
                                maximumFractionDigits: 4,
                              })} ${entry.code}`
                            : "سعر الصرف مقابل الدولار الأمريكي",
                        unit_en:
                          rate !== null
                            ? `1 US Dollar = ${rate.toLocaleString(locale, {
                                maximumFractionDigits: 4,
                              })} ${entry.code}`
                            : "Exchange rate against the US Dollar",
                        suffix_ar: entry.code,
                        suffix_en: entry.code,
                        updatedAt: liveDate || null,
                      },
                      series: shareSeries,
                      note_ar:
                        "السجل المتاح يغطي آخر 30 يوماً من اللقطات اليومية المسجّلة؛ لا تُملأ الأيام المفقودة.",
                      note_en:
                        "The available history covers the last 30 days of recorded daily snapshots; missing days are not filled in.",
                    }
                  : undefined
              }
            />
            <SaveItemButton
              item={{
                item_type: "currency",
                item_key: entry.code,
                label_ar: entry.name_ar,
                label_en: entry.name_en,
                href: `/currency/${entry.code}`,
              }}
            />
            <Link
              href={`/news/currency/${encodeURIComponent(entry.code)}`}
              className={buttonVariants({ variant: "outline", size: "sm" })}
            >
              <CalendarDays className="size-4" />
              {lang === "ar" ? "تقرير السعر" : "Price report"}
            </Link>
            <Button variant="outline" size="sm" onClick={reload} disabled={isLoading}>
              <RefreshCw className={`size-4 ${isLoading ? "animate-spin" : ""}`} />
              {t("common.refresh")}
            </Button>
          </div>
        </div>

        {error && !isLoading ? (
          <Card className="bg-card">
            <CardContent className="flex flex-col items-center justify-center py-16">
              <AlertTriangle className="mb-4 size-12 text-red-400" />
              <p className="font-medium text-red-400">{t("currency.loadError")}</p>
              <Button variant="outline" size="sm" className="mt-4" onClick={reload}>
                <RefreshCw className="size-4" />
                {t("common.retry")}
              </Button>
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-4 lg:grid-cols-3">
            <Card className="bg-card lg:col-span-1">
              <CardContent className="p-5">
                <p className="mb-1 text-sm font-medium text-foreground">{t("currency.detail.code")}</p>
                <p className="mb-4 font-mono text-[28px] leading-[1.1] font-semibold tracking-[-0.02em] text-[var(--apple-blue)]">{entry?.code ?? code}</p>

                <p className="mb-1 text-sm text-muted-foreground">{t("currency.detail.rateVsUsd")}</p>
                {isLoading ? (
                  <Skeleton className="h-6 w-28" />
                ) : rate !== null ? (
                  <p className="font-mono text-[17px] leading-snug font-semibold tracking-[-0.02em] text-foreground">
                    {rate.toLocaleString(locale, { maximumFractionDigits: 4 })}{" "}
                    <span className="text-sm text-muted-foreground">{entry?.code ?? code}</span>
                  </p>
                ) : (
                  <p className="font-mono text-[17px] leading-snug font-semibold tracking-[-0.02em] text-red-400">{t("common.notAvailable")}</p>
                )}

                {changeInfo && (
                  <div className="mt-4 rounded-lg border border-[var(--apple-blue)]/20 bg-[var(--apple-paper-frost)] p-3">
                    <p className="text-xs text-muted-foreground">{t("currency.detail.dayChange")}</p>
                    <p
                      className={`mt-1 font-mono text-sm font-semibold ${
                        priceDirection(changeInfo.pct) === "up"
                          ? "text-emerald-500"
                          : priceDirection(changeInfo.pct) === "down"
                            ? "text-red-500"
                            : "text-muted-foreground"
                      }`}
                    >
                      {signedNumber(changeInfo.pct)}
                      {changeInfo.pct.toFixed(2)}%
                    </p>
                  </div>
                )}

                {liveDate && (
                  <p className="mt-4 text-xs text-muted-foreground/70">
                    {t("currency.ratesUpdated")}: {liveDate}
                  </p>
                )}
              </CardContent>
            </Card>

            <Card className="bg-card lg:col-span-2">
              <CardContent className="p-5">
                <h2 className="mb-1 font-heading text-base font-semibold text-foreground">
                  {t("currency.detail.summary")}
                </h2>
                {entry && (
                  <p className="text-sm leading-relaxed text-muted-foreground">
                    {lang === "ar"
                      ? `${entry.name_ar} (${entry.symbol}) هي إحدى العملات المدعومة على هذا الموقع. ` +
                        (rate !== null
                          ? `سعر الصرف الحالي لها هو 1 دولار أمريكي = ${rate.toLocaleString(locale, { maximumFractionDigits: 4 })} ${entry.code}. `
                          : "تعذر جلب سعر الصرف الحالي لها حالياً. ") +
                        (changeInfo
                          ? `غيرت قيمتها بنسبة ${changeInfo.pct >= 0 ? "+" : ""}${changeInfo.pct.toFixed(2)}% خلال آخر ${HISTORY_DAYS} يوماً.`
                          : "لا توجد بيانات تاريخية كافية لوصف حركتها عبر الزمن حالياً.")
                      : `${entry.name_en} (${entry.symbol}) is one of the supported currencies on this site. ` +
                        (rate !== null
                          ? `Its current exchange rate is 1 US Dollar = ${rate.toLocaleString(locale, { maximumFractionDigits: 4 })} ${entry.code}. `
                          : "Its current exchange rate is unavailable right now. ") +
                        (changeInfo
                          ? `Its value changed by ${changeInfo.pct >= 0 ? "+" : ""}${changeInfo.pct.toFixed(2)}% over the last ${HISTORY_DAYS} days.`
                          : "There is not enough historical data to describe its movement over time yet.")}
                  </p>
                )}
              </CardContent>
            </Card>
          </div>
        )}

        <Card className="bg-card">
          <CardContent className="p-5">
            <h2 className="font-heading text-base font-semibold text-foreground">{t("currency.detail.chart")}</h2>
            <p className="mb-4 max-w-3xl text-xs leading-relaxed text-muted-foreground">
              {t("currency.detail.chartDesc")}
            </p>
            {historyLoading ? (
              <Skeleton className="h-[300px] w-full" />
            ) : history.length < 2 ? (
              <div className="flex flex-col items-center justify-center py-16">
                <p className="text-sm text-muted-foreground">{t("currency.detail.noHistory")}</p>
              </div>
            ) : (
              <div className="h-[300px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={history} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                    <defs>
                      <linearGradient id="grad-cd" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor={GOLD} stopOpacity={0.3} />
                        <stop offset="95%" stopColor={GOLD} stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" opacity={0.3} />
                    <XAxis
                      dataKey="label"
                      tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      domain={["auto", "auto"]}
                      tickFormatter={(v: number) => v.toLocaleString("en-US", { maximumFractionDigits: 4 })}
                      tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                      width={70}
                    />
                    <Tooltip content={<ChartTooltip />} />
                    <Area
                      type="monotone"
                      dataKey="value"
                      stroke={GOLD}
                      strokeWidth={2}
                      fill="url(#grad-cd)"
                      dot={false}
                      activeDot={{ r: 4, stroke: GOLD, strokeWidth: 2 }}
                      connectNulls
                      animationDuration={300}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="bg-card">
          <CardContent className="p-5">
            <h2 className="font-heading text-base font-semibold text-foreground">{t("currency.detail.compare")}</h2>
            <p className="mb-4 text-xs text-muted-foreground">{t("currency.detail.compareDesc")}</p>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/30">
                    <th className="px-4 py-3 text-start font-medium text-muted-foreground">
                      {t("currency.colCurrency")}
                    </th>
                    <th className="px-4 py-3 text-start font-medium text-muted-foreground">
                      {t("currency.detail.rateVsUsd")}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {comparison.map((row) => (
                    <tr
                      key={row.code}
                      className="border-b border-border last:border-b-0 hover:bg-muted/20 transition-colors"
                    >
                      <td className="px-4 py-3 font-medium text-foreground">
                        {row.label}{" "}
                        <span className="ms-1 text-xs text-muted-foreground">({row.symbol})</span>
                      </td>
                      <td className="px-4 py-3 font-mono font-semibold text-[var(--apple-blue)]">
                        {row.value !== null
                          ? row.value.toLocaleString(locale, { maximumFractionDigits: 6 })
                          : t("common.notAvailable")}{" "}
                        <span className="font-sans text-xs font-normal text-muted-foreground">USD = 1</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      </motion.div>
    </div>
  )
}
