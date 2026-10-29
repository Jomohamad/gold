"use client";

import { useState, useRef, useCallback, useEffect, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import {
  Download,
  Maximize2,
  Minimize2,
  TrendingUp,
  Coins,
  Globe,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import PriceHistoryChart from "@/components/charts/price-history-chart";
import { useGoldPrices } from "@/hooks/use-gold";
import { useLanguage } from "@/contexts/language-context";
import { trackEvent } from "@/lib/analytics";
import { periodByKey, type CompareItem } from "@/lib/compare";
import { parseTimestamp } from "@/lib/daily-report-core";
import {
  currencyCurrent,
  currencySeries,
  fetchCurrencyBundle,
} from "@/lib/currency-series";
import { CURRENCIES, type GoldPrice } from "@/types";
import { cn } from "@/lib/utils";

type ChartSource = "gold" | "currency";

const DEFAULT_KARATS = ["24K", "21K", "18K"];
const DEFAULT_CURRENCIES = ["USD", "SAR", "AED"];
const MAX_SERIES = 6;

export default function ChartsPageClient() {
  const { data: pricesData, error, refetch, isFetching } = useGoldPrices();
  const { lang, t } = useLanguage();
  const [source, setSource] = useState<ChartSource>("gold");
  const [activeFilter, setActiveFilter] = useState<string>("30d");
  const [selectedKarats, setSelectedKarats] = useState<string[]>(DEFAULT_KARATS);
  const [selectedCurrencies, setSelectedCurrencies] = useState<string[]>(DEFAULT_CURRENCIES);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [now, setNow] = useState(0);
  const chartRef = useRef<HTMLDivElement>(null);
  const locale = lang === "ar" ? "ar-EG" : "en-US";

  const currencyQuery = useQuery({
    queryKey: ["charts-currency"],
    queryFn: fetchCurrencyBundle,
    enabled: source === "currency",
    staleTime: 30 * 60 * 1000,
    retry: false,
  });

  useEffect(() => {
    setNow(Date.now());
    const interval = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(interval);
  }, []);

  const allHistory = useMemo(() => pricesData?.priceHistory ?? [], [pricesData?.priceHistory]);

  // Until the mount effect runs, anchor the chart on the newest recorded sample
  // so server HTML and the first client render are identical.
  const effectiveNow = useMemo(() => {
    if (now) return now;
    let newest = 0;
    for (const record of allHistory) {
      const time = parseTimestamp(record.recorded_at);
      if (time !== null && time > newest) newest = time;
    }
    for (const point of currencyQuery.data?.points ?? []) {
      const time = Date.parse(`${point.date}T12:00:00.000Z`);
      if (Number.isFinite(time) && time > newest) newest = time;
    }
    return newest || 1;
  }, [now, allHistory, currencyQuery.data]);

  const period = useMemo(() => periodByKey(activeFilter), [activeFilter]);

  const goldPrices = useMemo(
    () => (pricesData?.prices ?? []).filter((price) => price.unit !== "coin"),
    [pricesData?.prices]
  );

  const toggleKarat = useCallback((karat: string) => {
    setSelectedKarats((previous) => {
      if (previous.includes(karat)) {
        if (previous.length === 1) return previous;
        return previous.filter((value) => value !== karat);
      }
      if (previous.length >= MAX_SERIES) {
        return [...previous.slice(1), karat];
      }
      return [...previous, karat];
    });
  }, []);

  const toggleCurrency = useCallback((code: string) => {
    setSelectedCurrencies((previous) => {
      if (previous.includes(code)) {
        if (previous.length === 1) return previous;
        return previous.filter((value) => value !== code);
      }
      if (previous.length >= MAX_SERIES) {
        return [...previous.slice(1), code];
      }
      return [...previous, code];
    });
  }, []);

  const items = useMemo<CompareItem[]>(() => {
    if (source === "gold") {
      return goldPrices
        .filter((price: GoldPrice) => selectedKarats.includes(price.karat))
        .map((price) => {
          const points = allHistory
            .filter((record) => record.karat === price.karat)
            .map((record) => ({
              t: parseTimestamp(record.recorded_at),
              v: Number(record.sell_price),
            }))
            .filter(
              (point): point is { t: number; v: number } =>
                point.t !== null && Number.isFinite(point.t) && point.v > 0
            );
          return {
            id: `gold:${price.karat}`,
            kind: "gold" as const,
            ref: price.karat,
            label_ar: price.name_ar || t(`karat.${price.karat}`),
            label_en: price.name_en || t(`karat.${price.karat}`),
            unit_ar: "ج.م للجرام",
            unit_en: "EGP per gram",
            points,
            current: { t: effectiveNow, v: Number(price.sell_price) },
          };
        });
    }

    const bundle = currencyQuery.data;
    if (!bundle) return [];
    const next: CompareItem[] = [];
    for (const code of selectedCurrencies) {
      const currency = CURRENCIES.find((entry) => entry.code === code);
      if (!currency) continue;
      const points = currencySeries(bundle, code);
      const current = currencyCurrent(bundle, code, effectiveNow);
      if (!current && points.length === 0) continue;
      next.push({
        id: `currency:${code}`,
        kind: "currency",
        ref: code,
        label_ar: `${currency.name_ar} (${code})`,
        label_en: `${currency.name_en} (${code})`,
        unit_ar: `ج.م لكل 1 ${code}`,
        unit_en: `EGP per 1 ${code}`,
        points,
        current,
        note_ar: "سعر الصرف من مزوّد الأسعار المعتمد؛ السجل المتاح يغطي آخر 30 يوماً.",
        note_en: "Exchange rate from the site's provider; available history covers the last 30 days.",
      });
    }
    return next;
  }, [
    source,
    goldPrices,
    selectedKarats,
    selectedCurrencies,
    allHistory,
    currencyQuery.data,
    effectiveNow,
    t,
  ]);

  const chartItems = useMemo(() => {
    if (source === "gold") return items;
    return items.filter((item) => selectedCurrencies.includes(item.ref));
  }, [source, items, selectedCurrencies]);

  const filteredHistory = useMemo(() => {
    const cutoff = effectiveNow - period.ms;
    return allHistory.filter((item) => {
      const time = parseTimestamp(item.recorded_at);
      return time !== null && time >= cutoff && selectedKarats.includes(item.karat);
    });
  }, [allHistory, period.ms, effectiveNow, selectedKarats]);

  const toggleFullscreen = useCallback(() => {
    if (!document.fullscreenElement) {
      chartRef.current?.requestFullscreen();
      setIsFullscreen(true);
    } else {
      document.exitFullscreen();
      setIsFullscreen(false);
    }
  }, []);

  const downloadPNG = useCallback(() => {
    const svg = chartRef.current?.querySelector("svg");
    if (!svg) return;

    const svgData = new XMLSerializer().serializeToString(svg);
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const img = new Image();
    img.onload = () => {
      canvas.width = Math.max(1, Math.round(img.width * 2));
      canvas.height = Math.max(1, Math.round(img.height * 2));
      ctx.scale(2, 2);
      ctx.fillStyle = "#1a1a1a";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0);

      const link = document.createElement("a");
      link.download = `egoldlive-${source}-${activeFilter}.png`;
      link.href = canvas.toDataURL("image/png");
      link.click();
    };
    img.src = `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(svgData)))}`;
  }, [source, activeFilter]);

  const downloadCSV = useCallback(() => {
    const headers = ["Date", "Karat", "Buy Price", "Sell Price", "Unit"];
    const rows = filteredHistory.map((item) => [
      item.recorded_at,
      item.karat,
      item.buy_price,
      item.sell_price,
      item.unit,
    ]);

    const csv = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8;" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `gold-prices-${activeFilter}.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
  }, [filteredHistory, activeFilter]);

  const loadError = error || (source === "currency" && currencyQuery.error);

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        className="space-y-6"
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex size-10 items-center justify-center rounded-xl bg-gold/10">
              <TrendingUp className="size-5 text-gold" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-foreground">{t("charts.title")}</h1>
              <p className="text-sm text-muted-foreground">{t("charts.subtitle")}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={downloadCSV} disabled={source !== "gold"}>
              <Download className="size-4" />
              CSV
            </Button>
            <Button variant="outline" size="sm" onClick={downloadPNG} disabled={Boolean(loadError)}>
              <Download className="size-4" />
              PNG
            </Button>
            <Button variant="outline" size="icon-sm" onClick={toggleFullscreen}>
              {isFullscreen ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
            </Button>
          </div>
        </div>

        <div
          className="inline-flex rounded-xl border border-border/60 bg-card/40 p-1"
          role="tablist"
          aria-label={lang === "ar" ? "نوع البيانات" : "Data type"}
        >
          {(
            [
              ["gold", lang === "ar" ? "عيارات الذهب" : "Gold karats", Coins],
              ["currency", lang === "ar" ? "أسعار العملات" : "Currencies", Globe],
            ] as Array<[ChartSource, string, typeof Coins]>
          ).map(([value, label, Icon]) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={source === value}
              onClick={() => {
                setSource(value);
                trackEvent({
                  name: "tool_open",
                  path: "/charts",
                  meta: { tool: "charts", category: value },
                });
              }}
              className={cn(
                "flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/60",
                source === value
                  ? "bg-gold text-background shadow-lg shadow-gold/20"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <Icon className="size-4" />
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap gap-2">
          {source === "gold"
            ? goldPrices.map((price) => {
                const active = selectedKarats.includes(price.karat);
                const name =
                  lang === "ar" ? price.name_ar || price.karat : price.name_en || price.karat;
                return (
                  <button
                    key={price.karat}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleKarat(price.karat)}
                    className={cn(
                      "rounded-full border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/60",
                      active
                        ? "border-gold/50 bg-gold/10 text-gold"
                        : "border-border/60 text-muted-foreground hover:text-foreground"
                    )}
                  >
                    {name}
                  </button>
                );
              })
            : CURRENCIES.filter((currency) => currency.code !== "EGP").map((currency) => {
                const active = selectedCurrencies.includes(currency.code);
                return (
                  <button
                    key={currency.code}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleCurrency(currency.code)}
                    className={cn(
                      "rounded-full border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/60",
                      active
                        ? "border-gold/50 bg-gold/10 text-gold"
                        : "border-border/60 text-muted-foreground hover:text-foreground"
                    )}
                  >
                    {lang === "ar" ? currency.name_ar : currency.name_en}
                    <span className="ms-1 opacity-60" dir="ltr">
                      {currency.code}
                    </span>
                  </button>
                );
              })}
        </div>

        {loadError ? (
          <Card className="glass">
            <CardContent>
              <PriceHistoryChart
                items={[]}
                error
                onRetry={() => {
                  if (error) void refetch();
                  if (source === "currency") void currencyQuery.refetch();
                }}
              />
            </CardContent>
          </Card>
        ) : (
          <>
            <Card ref={chartRef} className="glass overflow-hidden">
              <CardContent>
                <PriceHistoryChart
                  items={chartItems}
                  loading={
                    source === "gold"
                      ? isFetching && allHistory.length === 0
                      : currencyQuery.isLoading
                  }
                  periodKey={activeFilter}
                  onPeriodChange={(key) => {
                    setActiveFilter(key);
                    trackEvent({
                      name: "tool_open",
                      path: "/charts",
                      meta: { tool: "charts", category: key },
                    });
                  }}
                  showStats={chartItems.length === 1}
                  latestTimestamp={
                    chartItems.length === 1
                      ? chartItems[0].points[chartItems[0].points.length - 1]?.t
                        ? new Date(
                            chartItems[0].points[chartItems[0].points.length - 1].t
                          ).toISOString()
                        : null
                      : null
                  }
                  emptyMessage={{
                    ar:
                      source === "gold"
                        ? "لا يوجد سجل أسعار لهذه العيارات بعد."
                        : "لا يتوفر سجل أسعار لهذه العملات حالياً.",
                    en:
                      source === "gold"
                        ? "No recorded price history for these karats yet."
                        : "No recorded exchange-rate history is available for these currencies.",
                  }}
                  note={
                    source === "gold"
                      ? {
                          ar: "المخطط يعرض القراءات المسجّلة فعلياً، مع الاحتفاظ بآخر سعر معروف بين القراءات.",
                          en: "The chart shows actual recorded samples, carrying the last known price forward between them.",
                        }
                      : undefined
                  }
                />
              </CardContent>
            </Card>

            {pricesData?.prices && pricesData.prices.length > 0 && (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {pricesData.prices
                  .filter((p) => ["24K", "22K", "21K", "18K"].includes(p.karat))
                  .map((price, i) => (
                    <motion.div
                      key={price.karat}
                      initial={{ opacity: 0, y: 20 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: i * 0.1 }}
                    >
                      <Card className="glass">
                        <CardHeader>
                          <CardTitle className="text-sm text-muted-foreground">
                            {lang === "ar" ? price.name_ar : price.name_en}
                          </CardTitle>
                        </CardHeader>
                        <CardContent>
                          <div className="space-y-1">
                            <div className="flex justify-between text-sm">
                              <span className="text-muted-foreground">{t("charts.buy")}</span>
                              <span className="font-mono font-semibold text-foreground">
                                {price.buy_price.toLocaleString(locale)} {t("common.currency")}
                              </span>
                            </div>
                            <div className="flex justify-between text-sm">
                              <span className="text-muted-foreground">{t("charts.sell")}</span>
                              <span className="font-mono font-semibold text-gold">
                                {price.sell_price.toLocaleString(locale)} {t("common.currency")}
                              </span>
                            </div>
                          </div>
                        </CardContent>
                      </Card>
                    </motion.div>
                  ))}
              </div>
            )}
          </>
        )}

        <p className="mx-auto max-w-3xl text-center text-sm leading-relaxed text-muted-foreground">
          {t("charts.guide")}
        </p>
      </motion.div>
    </div>
  );
}
