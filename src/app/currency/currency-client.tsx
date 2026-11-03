"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { motion } from "framer-motion"
import { ArrowLeftRight, RefreshCw, AlertTriangle, Globe } from "lucide-react"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { useLanguage } from "@/contexts/language-context"
import { CURRENCIES } from "@/types"

// Rates come from our own server-side proxy (/api/currency), which fetches the
// upstream provider once per cache window and keeps the third-party host out of
// the browser. Fetching the CDN directly from here meant every visitor hit the
// provider on their own and was blocked by our own CSP.
const RATES_ENDPOINT = "/api/currency"

interface RatesPayload {
  rates?: Record<string, number>
  date?: string
  fetchedAt?: string
  source?: string
}

interface RatesState {
  rates: Record<string, number>
  date: string
  fetchedAt: string
  source: string
}

export default function CurrencyPageClient() {
  const { lang, t } = useLanguage()
  const locale = lang === "ar" ? "ar-EG" : "en-US"

  const [data, setData] = useState<RatesState | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState(false)

  const [amount, setAmount] = useState("1")
  const [fromCode, setFromCode] = useState("egp")
  const [toCode, setToCode] = useState("usd")
  const [baseCode, setBaseCode] = useState("egp")

  const fetchRates = useCallback(async () => {
    try {
      const res = await fetch(RATES_ENDPOINT, { cache: "no-store" })
      if (!res.ok) throw new Error(`rates request failed: ${res.status}`)

      const json = (await res.json()) as RatesPayload
      if (!json?.rates || typeof json.rates !== "object") {
        throw new Error("rates payload missing 'rates' map")
      }

      setData({
        rates: json.rates,
        date: json.date ?? "",
        fetchedAt: json.fetchedAt ?? "",
        source: json.source ?? "live",
      })
      setError(false)
      setIsLoading(false)
    } catch (err) {
      console.error("[currency] failed to load rates:", err)
      setError(true)
      setIsLoading(false)
    }
  }, [])

  const reloadRates = useCallback(() => {
    setIsLoading(true)
    setError(false)
    void fetchRates()
  }, [fetchRates])

  useEffect(() => {
    const id = setTimeout(fetchRates, 0)
    return () => clearTimeout(id)
  }, [fetchRates])

  const rateOf = useCallback(
    (code: string) => data?.rates[code.toLowerCase()] ?? null,
    [data]
  )

  const convert = useCallback(
    (value: number, from: string, to: string): number | null => {
      const rFrom = rateOf(from)
      const rTo = rateOf(to)
      if (!rFrom || !rTo || !Number.isFinite(value)) return null
      return (value * rTo) / rFrom
    },
    [rateOf]
  )

  const currencyLabel = useCallback(
    (code: string) => {
      const entry = CURRENCIES.find((c) => c.code.toLowerCase() === code.toLowerCase())
      if (!entry) return code.toUpperCase()
      return lang === "ar" ? `${entry.name_ar} (${entry.symbol})` : `${entry.name_en} (${entry.symbol})`
    },
    [lang]
  )

  const numAmount = Number(amount)

  const converted = useMemo(
    () => (Number.isFinite(numAmount) ? convert(numAmount, fromCode, toCode) : null),
    [numAmount, convert, fromCode, toCode]
  )

  const unitRate = useMemo(() => convert(1, fromCode, toCode), [convert, fromCode, toCode])

  const comparisonRows = useMemo(
    () =>
      CURRENCIES.filter((c) => c.code.toLowerCase() !== baseCode.toLowerCase()).map((c) => ({
        code: c.code,
        label: lang === "ar" ? `${c.name_ar} (${c.symbol})` : `${c.name_en} (${c.symbol})`,
        baseToTarget: convert(1, baseCode, c.code),
        targetToBase: convert(1, c.code, baseCode),
      })),
    [baseCode, convert, lang]
  )

  const swap = () => {
    setFromCode(toCode)
    setToCode(fromCode)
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
          <div className="flex items-center gap-3">
            <div className="flex size-10 items-center justify-center rounded-full bg-secondary">
              <Globe className="size-5 text-[var(--apple-blue)]" />
            </div>
            <div>
              <h1 className="text-[28px] leading-[1.1] font-semibold tracking-[-0.02em] text-foreground">{t("nav.currency")}</h1>
              <p className="text-sm text-muted-foreground">{t("currency.subtitle")}</p>
            </div>
          </div>
          <Button variant="outline" size="sm" onClick={reloadRates} disabled={isLoading}>
            <RefreshCw className={`size-4 ${isLoading ? "animate-spin" : ""}`} />
            {t("common.refresh")}
          </Button>
        </div>

        <p className="max-w-3xl text-xs leading-relaxed text-muted-foreground">
          {t("currency.guide")}
        </p>

        {error ? (
          <Card className="bg-card">
            <CardContent className="flex flex-col items-center justify-center py-16">
              <AlertTriangle className="mb-4 size-12 text-red-400" />
              <p className="font-medium text-red-400">{t("currency.loadError")}</p>
              <Button variant="outline" size="sm" className="mt-4" onClick={reloadRates}>
                <RefreshCw className="size-4" />
                {t("common.retry")}
              </Button>
            </CardContent>
          </Card>
        ) : isLoading ? (
          <div className="grid gap-4 lg:grid-cols-2">
            {Array.from({ length: 2 }).map((_, i) => (
              <Card key={i} className="bg-card">
                <CardContent className="space-y-3 p-6">
                  <Skeleton className="h-4 w-24" />
                  <Skeleton className="h-10 w-full" />
                  <Skeleton className="h-10 w-full" />
                  <Skeleton className="h-14 w-full" />
                </CardContent>
              </Card>
            ))}
          </div>
        ) : (
          <Tabs defaultValue="convert">
            <TabsList className="bg-card mb-6 max-w-full w-full justify-start overflow-x-auto overscroll-x-contain">
              <TabsTrigger value="convert">{t("currency.converterTab")}</TabsTrigger>
              <TabsTrigger value="compare">{t("currency.compareTab")}</TabsTrigger>
            </TabsList>

            <TabsContent value="convert">
              <Card className="bg-card">
                <CardContent className="p-5">
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div className="space-y-1.5">
                      <label className="text-xs text-muted-foreground">{t("currency.amount")}</label>
                      <Input
                        type="number"
                        min="0"
                        step="any"
                        inputMode="decimal"
                        value={amount}
                        onChange={(e) => setAmount(e.target.value)}
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs text-muted-foreground">{t("currency.from")}</label>
                      <Select value={fromCode} onValueChange={(v) => v && setFromCode(v)}>
                        <SelectTrigger className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {CURRENCIES.map((c) => (
                            <SelectItem key={c.code} value={c.code.toLowerCase()}>
                              {currencyLabel(c.code)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs text-muted-foreground">{t("currency.to")}</label>
                      <Select value={toCode} onValueChange={(v) => v && setToCode(v)}>
                        <SelectTrigger className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {CURRENCIES.map((c) => (
                            <SelectItem key={c.code} value={c.code.toLowerCase()}>
                              {currencyLabel(c.code)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div className="mt-4 flex justify-center">
                    <Button
                      variant="outline"
                      size="icon"
                      onClick={swap}
                      aria-label={t("a11y.swapCurrencies")}
                    >
                      <ArrowLeftRight className="size-4" />
                    </Button>
                  </div>

                  <div className="mt-4 rounded-xl border border-[var(--apple-blue)]/20 bg-[var(--apple-paper-frost)] p-4 text-center">
                    <p className="text-xs text-muted-foreground">{t("currency.result")}</p>
                    {converted !== null ? (
                      <>
                        <p className="mt-1 break-all font-mono text-[34px] leading-[1.08] font-semibold tracking-[-0.02em] text-[var(--apple-blue)]">
                          {converted.toLocaleString(locale, {
                            maximumFractionDigits: converted < 10 ? 4 : 2,
                          })}
                          <span className="ms-2 text-sm font-normal text-muted-foreground">
                            {toCode.toUpperCase()}
                          </span>
                        </p>
                        {unitRate !== null && (
                          <p className="mt-2 text-xs text-muted-foreground">
                            {t("currency.rateLine")}:{" "}
                            <span className="font-mono font-semibold text-foreground">
                              1 {fromCode.toUpperCase()} ={" "}
                              {unitRate.toLocaleString(locale, { maximumFractionDigits: 4 })}{" "}
                              {toCode.toUpperCase()}
                            </span>
                          </p>
                        )}
                      </>
                    ) : (
                      <p className="mt-1 font-mono text-[21px] leading-snug font-semibold tracking-[-0.02em] text-red-400">
                        {t("common.notAvailable")}
                      </p>
                    )}
                  </div>
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="compare">
              <Card className="bg-card overflow-hidden">
                <CardContent className="p-0">
                  <div className="flex flex-col gap-3 border-b border-border p-4 sm:flex-row sm:items-center sm:justify-between">
                    <label className="text-xs font-medium text-muted-foreground">
                      {t("currency.base")}
                    </label>
                    <Select value={baseCode} onValueChange={(v) => v && setBaseCode(v)}>
                      <SelectTrigger className="w-full sm:w-56">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {CURRENCIES.map((c) => (
                          <SelectItem key={c.code} value={c.code.toLowerCase()}>
                            {currencyLabel(c.code)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-border bg-muted/30">
                          <th className="px-4 py-3 text-start font-medium text-muted-foreground">
                            {t("currency.colCurrency")}
                          </th>
                          <th className="px-4 py-3 text-start font-medium text-muted-foreground">
                            {t("currency.colOneBase")} (1 {baseCode.toUpperCase()})
                          </th>
                          <th className="px-4 py-3 text-start font-medium text-muted-foreground">
                            {t("currency.colOneOther")}
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {comparisonRows.map((row) => (
                          <tr
                            key={row.code}
                            className="border-b border-border last:border-b-0 hover:bg-muted/20 transition-colors"
                          >
                            <td className="px-4 py-3 font-medium text-foreground">{row.label}</td>
                            <td className="px-4 py-3 font-mono font-semibold text-[var(--apple-blue)]">
                              {row.baseToTarget !== null
                                ? row.baseToTarget.toLocaleString(locale, { maximumFractionDigits: 4 })
                                : t("common.notAvailable")}
                            </td>
                            <td className="px-4 py-3 font-mono text-muted-foreground">
                              {row.targetToBase !== null
                                ? row.targetToBase.toLocaleString(locale, { maximumFractionDigits: 6 })
                                : t("common.notAvailable")}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {data?.date && (
                    <p className="border-t border-border px-4 py-3 text-center text-xs text-muted-foreground/60">
                      {t("currency.ratesUpdated")}: {data.date}
                    </p>
                  )}
                </CardContent>
              </Card>
            </TabsContent>
          </Tabs>
        )}
      </motion.div>
    </div>
  )
}
