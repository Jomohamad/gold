"use client";

import { useMemo } from "react";
import { motion } from "framer-motion";
import {
  TrendingUp,
  TrendingDown,
  BarChart3,
  Activity,
  Zap,
  Target,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { usePrices } from "@/hooks/use-gold";
import { useLanguage } from "@/contexts/language-context";
import { priceDirection } from "@/lib/price-direction";
import type { GoldPrice, PriceHistory } from "@/types";

/**
 * Real historical series built from the `price_history` table.
 *
 * The previous implementation called generateMockHistory(), which invented 31
 * days of prices with Math.sin() around today's price. Every chart and average
 * on this page was therefore fabricated. Only recorded rows are used now, and
 * the page degrades to an explicit "not enough data" state instead of guessing.
 */
function buildRealSeries(
  prices: GoldPrice[],
  history: PriceHistory[]
): Map<string, PriceHistory[]> {
  const active = new Set(
    prices.filter((p) => p.is_active === 1).map((p) => p.karat.toUpperCase())
  );

  const byKarat = new Map<string, PriceHistory[]>();
  for (const record of history) {
    const karat = record.karat?.toUpperCase();
    if (!karat) continue;
    if (active.size > 0 && !active.has(karat)) continue;
    const list = byKarat.get(karat);
    if (list) list.push(record);
    else byKarat.set(karat, [record]);
  }

  // Oldest -> newest, and drop anything without usable numbers.
  for (const [karat, list] of byKarat) {
    const clean = list
      .filter((r) => Number.isFinite(r.buy_price) && Number.isFinite(r.sell_price))
      .sort((a, b) => a.recorded_at.localeCompare(b.recorded_at));
    byKarat.set(karat, clean);
  }

  return byKarat;
}

function AnimatedNumber({ value, prefix = "", suffix = "" }: { value: number | null; prefix?: string; suffix?: string }) {
  if (value === null || !Number.isFinite(value)) {
    return (
      <motion.span
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        className="text-sm font-medium text-muted-foreground"
      >
        —
      </motion.span>
    );
  }
  return (
    <motion.span
      key={value}
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className="font-mono text-[28px] leading-[1.1] font-semibold tracking-[-0.02em] text-foreground"
    >
      {prefix}
      {value.toLocaleString("ar-EG")}
      {suffix}
    </motion.span>
  );
}

function MiniSparkline({ data, color = "#0071e3" }: { data: number[]; color?: string }) {
  if (!data || data.length < 2) return null;
  const max = Math.max(...data);
  const min = Math.min(...data);
  const range = max - min || 1;
  const height = 40;
  const width = 120;
  const barWidth = Math.max(width / data.length - 1, 3);

  return (
    <svg width={width} height={height} className="opacity-60">
      {data.map((val, i) => {
        const barHeight = ((val - min) / range) * (height - 4) + 2;
        return (
          <rect
            key={i}
            x={i * (barWidth + 1)}
            y={height - barHeight}
            width={barWidth}
            height={barHeight}
            fill={color}
            rx={1}
            opacity={0.4 + (val - min) / range * 0.6}
          />
        );
      })}
    </svg>
  );
}

export default function AnalyticsContent() {
  const { data: pricesData, isLoading } = usePrices({ live: false });
  const { t, lang } = useLanguage();

  const activePrices = useMemo(
    () =>
      (pricesData?.prices ?? [])
        .filter((p) => p.is_active === 1)
        .sort((a, b) => a.sort_order - b.sort_order),
    [pricesData]
  );

  const byKarat = useMemo(
    () => buildRealSeries(activePrices, pricesData?.priceHistory ?? []),
    [activePrices, pricesData]
  );

  const stats = useMemo(() => {
    if (activePrices.length === 0) return null;

    const allBuy = activePrices.map((p) => p.buy_price);
    const allSell = activePrices.map((p) => p.sell_price);

    const highestToday = Math.max(...allSell);
    const lowestToday = Math.min(...allBuy);

    // Prefer 21K recorded history; otherwise the karat with the most records.
    const preferredKarat = byKarat.has("21K") ? "21K" : null;
    const seriesSource =
      preferredKarat !== null
        ? byKarat.get("21K")!
        : Array.from(byKarat.entries()).sort((a, b) => b[1].length - a[1].length)[0]?.[1] ?? [];

    const recordedBuy = seriesSource.map((h) => h.buy_price);

    // Only aggregate windows we actually have records for. No padding, no
    // invented values: if there is no history yet, these stay null and the UI
    // says so rather than showing a fabricated average.
    const weeklyData = recordedBuy.slice(-7);
    const monthlyData = recordedBuy.slice(-30);

    const average = (values: number[]) =>
      values.length > 0
        ? Math.round(values.reduce((a, b) => a + b, 0) / values.length)
        : null;

    const weeklyAvg = average(weeklyData);
    const monthlyAvg = average(monthlyData);

    const weekChange =
      weeklyData.length >= 2 && weeklyData[0] !== 0
        ? ((weeklyData[weeklyData.length - 1] - weeklyData[0]) / weeklyData[0]) * 100
        : null;

    const volatility =
      monthlyData.length >= 2
        ? Math.round(
            Math.sqrt(
              monthlyData.reduce((sum, val) => {
                const mean = monthlyData.reduce((a, b) => a + b, 0) / monthlyData.length;
                return sum + Math.pow(val - mean, 2);
              }, 0) / monthlyData.length
            )
          )
        : null;

    return {
      highestToday,
      lowestToday,
      weeklyAvg,
      monthlyAvg,
      weekChange,
      volatility,
      sparkData: weeklyData.length > 1 ? weeklyData : monthlyData,
      monthlySparkData: monthlyData,
      recordCount: seriesSource.length,
      sourceKarat: preferredKarat ?? Array.from(byKarat.entries()).sort((a, b) => b[1].length - a[1].length)[0]?.[0] ?? "",
    };
  }, [activePrices, byKarat]);

  if (isLoading && !stats) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <p className="text-muted-foreground">{t("common.loading")}</p>
      </div>
    );
  }

  // Today's prices are always real, so keep the page useful while stating
  // clearly that the historical charts need more recorded data.
  const cards = stats
    ? [
        {
          title: t("analytics.highest"),
          titleEn: "Highest Price Today",
          value: stats.highestToday,
          prefix: "",
          suffix: lang === "ar" ? " ج.م" : " EGP",
          icon: TrendingUp,
          color: "#0071e3",
          sparkData: stats.sparkData,
          trend: "up" as const,
        },
        {
          title: t("analytics.lowest"),
          titleEn: "Lowest Price Today",
          value: stats.lowestToday,
          prefix: "",
          suffix: lang === "ar" ? " ج.م" : " EGP",
          icon: TrendingDown,
          color: "#EF4444",
          sparkData: stats.sparkData,
          trend: "down" as const,
        },
        {
          title: t("analytics.weeklyAvg"),
          titleEn: "Weekly Average",
          value: stats.weeklyAvg,
          prefix: "",
          suffix: lang === "ar" ? " ج.م" : " EGP",
          icon: BarChart3,
          color: "#3B82F6",
          sparkData: stats.sparkData,
          trend: priceDirection(stats.weekChange),
        },
        {
          title: t("analytics.monthlyAvg"),
          titleEn: "Monthly Average",
          value: stats.monthlyAvg,
          prefix: "",
          suffix: lang === "ar" ? " ج.م" : " EGP",
          icon: Activity,
          color: "#8B5CF6",
          sparkData: stats.monthlySparkData,
          trend: "up" as const,
        },
        {
          title: t("analytics.trend"),
          titleEn: "Market Trend",
          value: stats.weekChange === null ? null : Math.abs(Math.round(stats.weekChange * 10) / 10),
          prefix:
            stats.weekChange === null
              ? ""
              : stats.weekChange > 0
                ? "+"
                : stats.weekChange < 0
                  ? "-"
                  : "",
          suffix: "%",
          icon: Zap,
          color:
            priceDirection(stats.weekChange) === "up"
              ? "#22C55E"
              : priceDirection(stats.weekChange) === "down"
                ? "#EF4444"
                : "var(--muted-foreground)",
          sparkData: stats.sparkData,
          trend: priceDirection(stats.weekChange),
        },
        {
          title: t("analytics.volatility"),
          titleEn: "Price Volatility",
          value: stats.volatility,
          prefix: "±",
          suffix: lang === "ar" ? " ج.م" : " EGP",
          icon: Target,
          color: "#34c759",
          sparkData: stats.monthlySparkData,
          trend: "up" as const,
        },
      ]
    : [];

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        className="space-y-8"
      >
        <div className="flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-full bg-secondary">
            <BarChart3 className="size-5 text-[var(--apple-blue)]" />
          </div>
          <div>
            <h1 className="text-[28px] leading-[1.1] font-semibold tracking-[-0.02em] text-foreground">{t("analytics.title")}</h1>
            <p className="text-sm text-muted-foreground">
              {t("analytics.subtitle")}
            </p>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {cards.map((card, i) => {
            const Icon = card.icon;
            return (
              <motion.div
                key={card.titleEn}
                initial={{ opacity: 0, y: 30 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.1, duration: 0.5 }}
              >
                <Card className="bg-card group overflow-hidden border-border transition-all hover:border-[var(--apple-blue)]/30 ">
                  <CardContent className="space-y-4">
                    <div className="flex items-start justify-between">
                      <div className="space-y-2">
                        <p className="text-xs font-medium text-muted-foreground">
                          {card.title}
                        </p>
                        <AnimatedNumber
                          value={card.value}
                          prefix={card.prefix}
                          suffix={card.suffix}
                        />
                      </div>
                      <div
                        className="flex size-10 shrink-0 items-center justify-center rounded-full transition-colors"
                        style={{ backgroundColor: `${card.color}15` }}
                      >
                        <Icon className="size-5" style={{ color: card.color }} />
                      </div>
                    </div>
                    <div className="flex items-center justify-between border-t border-border pt-3">
                      <MiniSparkline data={card.sparkData} color={card.color} />
                      {card.value === null ? (
                        <span className="flex items-center gap-1 text-xs font-medium text-muted-foreground">
                          {t("analytics.noData")}
                        </span>
                      ) : (
                        <span
                          className={`flex items-center gap-1 text-xs font-medium ${
                            card.trend === "up"
                              ? "text-emerald-500"
                              : card.trend === "down"
                                ? "text-red-500"
                                : "text-muted-foreground"
                          }`}
                        >
                          {card.trend === "up" ? (
                            <TrendingUp className="size-3" />
                          ) : card.trend === "down" ? (
                            <TrendingDown className="size-3" />
                          ) : null}
                          {card.trend === "up"
                            ? t("analytics.rising")
                            : card.trend === "down"
                              ? t("analytics.falling")
                              : lang === "ar"
                                ? "دون تغيير"
                                : "Unchanged"}
                        </span>
                      )}
                    </div>
                  </CardContent>
                </Card>
              </motion.div>
            );
          })}
        </div>

        <p className="text-xs text-muted-foreground">
          {lang === "ar"
            ? stats && stats.recordCount > 0
              ? `متوسط الأسعار محسوب من ${stats.recordCount} سجلًا حقيقيًا${stats.sourceKarat ? ` لعيار ${stats.sourceKarat}` : ""}.`
              : "لا توجد سجلات أسعار تاريخية كافية بعد لعرض المتوسطات."
            : stats && stats.recordCount > 0
              ? `Averages are calculated from ${stats.recordCount} recorded price points${stats.sourceKarat ? ` for ${stats.sourceKarat}` : ""}.`
              : "Not enough recorded price history yet to show averages."}
        </p>
      </motion.div>
    </div>
  );
}
