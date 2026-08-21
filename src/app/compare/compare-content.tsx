"use client";

import { useState, useMemo, useEffect } from "react";
import { motion } from "framer-motion";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from "recharts";
import { GitCompareArrows, TrendingUp, TrendingDown } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useGoldPrices } from "@/hooks/use-gold";
import { useLanguage } from "@/contexts/language-context";
import type { PriceHistory } from "@/types";

interface PeriodData {
  label: string;
  value: string;
  daysAgo: number;
}

const PERIOD_KEYS = [
  { key: "compare.periodToday", value: "today", daysAgo: 0 },
  { key: "compare.periodYesterday", value: "yesterday", daysAgo: 1 },
  { key: "compare.periodWeek", value: "week", daysAgo: 7 },
  { key: "compare.periodMonth", value: "month", daysAgo: 30 },
  { key: "compare.periodYear", value: "year", daysAgo: 365 },
] as const;

function findRecordAt(
  history: PriceHistory[],
  karat: string,
  daysAgo: number,
  now: number
): PriceHistory | null {
  const target = now - daysAgo * 86_400_000;
  let best: PriceHistory | null = null;
  let bestTime = -Infinity;
  for (const rec of history) {
    if (rec.karat !== karat) continue;
    const time = new Date(rec.recorded_at).getTime();
    if (time <= target && time > bestTime) {
      best = rec;
      bestTime = time;
    }
  }
  return best;
}

function CustomTooltip({
  active,
  payload,
  label,
  locale,
}: {
  active?: boolean;
  payload?: Array<{ name: string; value: number; color: string }>;
  label?: string;
  locale?: string;
}) {
  if (!active || !payload?.length) return null;
  return (
    <div className="glass rounded-xl border border-border/50 px-4 py-3 shadow-2xl">
      <p className="mb-2 text-xs text-muted-foreground">{label}</p>
      <div className="space-y-1">
        {payload.map((entry) => (
          <div
            key={entry.name}
            className="flex items-center justify-between gap-4"
          >
            <div className="flex items-center gap-2">
              <span
                className="size-2 rounded-full"
                style={{ backgroundColor: entry.color }}
              />
              <span className="text-xs text-foreground/80">{entry.name}</span>
            </div>
            <span className="font-mono text-xs font-semibold text-gold">
              {Number(entry.value).toLocaleString(locale)} ج.م
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function CompareContent() {
  const { data: pricesData, error } = useGoldPrices();
  const prices = useMemo(() => pricesData?.prices ?? [], [pricesData]);
  const { lang, t } = useLanguage();
  const locale = lang === "ar" ? "ar-EG" : "en-US";

  const [selectedKarat, setSelectedKarat] = useState<string>("21K");
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(interval);
  }, []);

  const periods: PeriodData[] = useMemo(
    () =>
      PERIOD_KEYS.map((p) => ({
        label: t(p.key),
        value: p.value,
        daysAgo: p.daysAgo,
      })),
    [t]
  );

  const displayName = useMemo(() => {
    return t(`karat.${selectedKarat}`);
  }, [selectedKarat, t]);

  const allHistory = useMemo(
    () => pricesData?.priceHistory ?? [],
    [pricesData?.priceHistory]
  );

  const chartData = useMemo(() => {
    return periods
      .map((period) => {
        const live = prices.find((p) => p.karat === selectedKarat);
        if (period.daysAgo === 0 && live) {
          return {
            name: period.label,
            شراء: live.buy_price,
            بيع: live.sell_price,
          };
        }
        const rec = findRecordAt(allHistory, selectedKarat, period.daysAgo, now);
        if (!rec) return null;
        return {
          name: period.label,
          شراء: rec.buy_price,
          بيع: rec.sell_price,
        };
      })
      .filter(
        (
          entry
        ): entry is { name: string; شراء: number; بيع: number } => entry !== null
      );
  }, [selectedKarat, prices, periods, allHistory, now]);

  const currentData = useMemo(() => {
    const live = prices.find((p) => p.karat === selectedKarat);
    const latest = findRecordAt(allHistory, selectedKarat, 0, now);
    const dayAgo = findRecordAt(allHistory, selectedKarat, 1, now);
    const sell = live?.sell_price ?? latest?.sell_price ?? 0;
    const buy = live?.buy_price ?? latest?.buy_price ?? 0;
    const changePercent =
      dayAgo && dayAgo.sell_price > 0
        ? ((sell - dayAgo.sell_price) / dayAgo.sell_price) * 100
        : 0;
    return { buy, sell, changePercent };
  }, [selectedKarat, prices, allHistory, now]);

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        className="space-y-8"
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex size-10 items-center justify-center rounded-xl bg-gold/10">
              <GitCompareArrows className="size-5 text-gold" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-foreground">
                {t("compare.title")}
              </h1>
              <p className="text-sm text-muted-foreground">
                {t("compare.subtitle")}
              </p>
            </div>
          </div>

          <Select
            value={selectedKarat}
            onValueChange={(v) => v && setSelectedKarat(v)}
          >
            <SelectTrigger className="w-40">
              <SelectValue placeholder={t("goldCalc.karat")} />
            </SelectTrigger>
            <SelectContent>
              {prices.map((p) => (
                <SelectItem key={p.karat} value={p.karat}>
                  {t(`karat.${p.karat}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1 }}
        >
          <Card className="glass border-border/50">
            <CardContent className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-1">
                <p className="text-sm text-muted-foreground">{displayName}</p>
                <div className="flex items-baseline gap-2">
                  <span className="font-mono text-3xl font-bold text-foreground">
                    {currentData.sell.toLocaleString(locale)}
                  </span>
                  <span className="text-sm text-muted-foreground">
                    {t("compare.gramUnit")}
                  </span>
                </div>
              </div>
              <div className="flex gap-6">
                <div className="text-center">
                  <p className="text-xs text-muted-foreground">{t("compare.buy")}</p>
                  <p className="font-mono text-lg font-semibold text-foreground">
                    {currentData.buy.toLocaleString(locale)}
                  </p>
                </div>
                <div className="text-center">
                  <p className="text-xs text-muted-foreground">{t("compare.sell")}</p>
                  <p className="font-mono text-lg font-semibold text-gold">
                    {currentData.sell.toLocaleString(locale)}
                  </p>
                </div>
                <div className="text-center">
                  <p className="text-xs text-muted-foreground">{t("compare.change")}</p>
                  <p
                    className={`flex items-center gap-1 font-mono text-lg font-semibold ${
                      currentData.changePercent >= 0
                        ? "text-emerald-500"
                        : "text-red-500"
                    }`}
                  >
                    {currentData.changePercent >= 0 ? (
                      <TrendingUp className="size-4" />
                    ) : (
                      <TrendingDown className="size-4" />
                    )}
                    {currentData.changePercent >= 0 ? "+" : ""}
                    {currentData.changePercent.toFixed(1)}%
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 30 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2, duration: 0.5 }}
        >
          <Card className="glass border-border/50">
            <CardContent>
              {error ? (
                <div className="flex flex-col items-center justify-center py-16">
                  <p className="text-red-400 font-medium">{t("charts.loadError")}</p>
                  <p className="text-sm text-muted-foreground mt-2">{t("charts.loadErrorDesc")}</p>
                </div>
              ) : prices.length === 0 || chartData.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-16">
                  <p className="text-muted-foreground">{t("common.noResults")}</p>
                </div>
              ) : (
                <div className="h-[400px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={chartData}
                      margin={{ top: 10, right: 10, left: 0, bottom: 0 }}
                    >
                      <CartesianGrid
                        strokeDasharray="3 3"
                        stroke="var(--border)"
                        opacity={0.3}
                      />
                      <XAxis
                        dataKey="name"
                        tick={{
                          fill: "var(--muted-foreground)",
                          fontSize: 12,
                        }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis
                        tick={{
                          fill: "var(--muted-foreground)",
                          fontSize: 11,
                        }}
                        axisLine={false}
                        tickLine={false}
                        width={50}
                      />
                      <Tooltip
                        formatter={(value, name) => [
                          `${Number(value).toLocaleString(locale)} ج.م`,
                          name,
                        ]}
                        content={<CustomTooltip locale={locale} />}
                      />
                      <Legend
                        formatter={(value: string) => value}
                        wrapperStyle={{ fontSize: 12 }}
                      />
                      <Bar
                        dataKey="شراء"
                        fill="#3B82F6"
                        radius={[4, 4, 0, 0]}
                        maxBarSize={40}
                      />
                      <Bar
                        dataKey="بيع"
                        fill="#FBBF24"
                        radius={[4, 4, 0, 0]}
                        maxBarSize={40}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </CardContent>
          </Card>
        </motion.div>

        <p className="mx-auto max-w-3xl text-center text-sm leading-relaxed text-muted-foreground">
          {t("compare.guide")}
        </p>
      </motion.div>
    </div>
  );
}
