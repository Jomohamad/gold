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
import { useGoldPrices } from "@/hooks/use-gold";
import { useLanguage } from "@/contexts/language-context";
import type { GoldPrice, PriceHistory } from "@/types";

function generateMockHistory(prices: GoldPrice[]): PriceHistory[] {
  const data: PriceHistory[] = [];
  const now = Date.now();
  for (let i = 30; i >= 0; i--) {
    const date = new Date(now - i * 86400000);
    for (const p of prices) {
      if (!p.is_active) continue;
      const noise = Math.sin(i * 0.3) * p.sell_price * 0.02;
      data.push({
        id: i,
        karat: p.karat,
        buy_price: Math.round(p.buy_price + noise - p.sell_price * 0.01),
        sell_price: Math.round(p.sell_price + noise),
        unit: p.unit,
        recorded_at: date.toISOString(),
      });
    }
  }
  return data;
}

function AnimatedNumber({ value, prefix = "", suffix = "" }: { value: number; prefix?: string; suffix?: string }) {
  return (
    <motion.span
      key={value}
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className="font-mono text-2xl font-bold text-foreground"
    >
      {prefix}
      {value.toLocaleString("ar-EG")}
      {suffix}
    </motion.span>
  );
}

function MiniSparkline({ data, color = "#FBBF24" }: { data: number[]; color?: string }) {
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
  const { data: pricesData } = useGoldPrices();
  const prices = pricesData?.prices ?? [];
  const { t } = useLanguage();

  const activePrices = useMemo(
    () => prices.filter((p) => p.is_active === 1).sort((a, b) => a.sort_order - b.sort_order),
    [prices]
  );

  const history = useMemo(() => generateMockHistory(prices), [prices]);

  const stats = useMemo(() => {
    if (activePrices.length === 0) return null;

    const allBuy = activePrices.map((p) => p.buy_price);
    const allSell = activePrices.map((p) => p.sell_price);

    const highestToday = Math.max(...allSell);
    const lowestToday = Math.min(...allBuy);

    const recentBuy = history.filter((h) => h.karat === "21K").map((h) => h.buy_price);
    const weeklyData = recentBuy.slice(-7);
    const monthlyData = recentBuy.slice(-30);

    const weeklyAvg = weeklyData.length
      ? Math.round(weeklyData.reduce((a, b) => a + b, 0) / weeklyData.length)
      : 0;
    const monthlyAvg = monthlyData.length
      ? Math.round(monthlyData.reduce((a, b) => a + b, 0) / monthlyData.length)
      : 0;

    const weekChange = weeklyData.length >= 2
      ? ((weeklyData[weeklyData.length - 1] - weeklyData[0]) / weeklyData[0]) * 100
      : 0;

    const volatility = monthlyData.length >= 2
      ? Math.round(
          Math.sqrt(
            monthlyData.reduce((sum, val) => {
              const mean = monthlyData.reduce((a, b) => a + b, 0) / monthlyData.length;
              return sum + Math.pow(val - mean, 2);
            }, 0) / monthlyData.length
          )
        )
      : 0;

    return {
      highestToday,
      lowestToday,
      weeklyAvg,
      monthlyAvg,
      weekChange,
      volatility,
      sparkData: weeklyData,
      monthlySparkData: monthlyData,
    };
  }, [activePrices, history]);

  if (!stats) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <p className="text-muted-foreground">{t("common.loading")}</p>
      </div>
    );
  }

  const cards = [
    {
      title: t("analytics.highest"),
      titleEn: "Highest Price Today",
      value: stats.highestToday,
      prefix: "",
      suffix: " ج.م",
      icon: TrendingUp,
      color: "#FBBF24",
      sparkData: stats.sparkData,
      trend: "up" as const,
    },
    {
      title: t("analytics.lowest"),
      titleEn: "Lowest Price Today",
      value: stats.lowestToday,
      prefix: "",
      suffix: " ج.م",
      icon: TrendingDown,
      color: "#EF4444",
      sparkData: stats.sparkData.map((v) => v - 200),
      trend: "down" as const,
    },
    {
      title: t("analytics.weeklyAvg"),
      titleEn: "Weekly Average",
      value: stats.weeklyAvg,
      prefix: "",
      suffix: " ج.م",
      icon: BarChart3,
      color: "#3B82F6",
      sparkData: stats.sparkData,
      trend: stats.weekChange >= 0 ? ("up" as const) : ("down" as const),
    },
    {
      title: t("analytics.monthlyAvg"),
      titleEn: "Monthly Average",
      value: stats.monthlyAvg,
      prefix: "",
      suffix: " ج.م",
      icon: Activity,
      color: "#8B5CF6",
      sparkData: stats.monthlySparkData,
      trend: "up" as const,
    },
    {
      title: t("analytics.trend"),
      titleEn: "Market Trend",
      value: Math.abs(Math.round(stats.weekChange * 10) / 10),
      prefix: stats.weekChange >= 0 ? "+" : "-",
      suffix: "%",
      icon: Zap,
      color: stats.weekChange >= 0 ? "#22C55E" : "#EF4444",
      sparkData: stats.sparkData,
      trend: stats.weekChange >= 0 ? ("up" as const) : ("down" as const),
    },
    {
      title: t("analytics.volatility"),
      titleEn: "Price Volatility",
      value: stats.volatility,
      prefix: "±",
      suffix: " ج.م",
      icon: Target,
      color: "#F59E0B",
      sparkData: stats.monthlySparkData,
      trend: "up" as const,
    },
  ];

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        className="space-y-8"
      >
        <div className="flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-xl bg-gold/10">
            <BarChart3 className="size-5 text-gold" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-foreground">{t("analytics.title")}</h1>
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
                <Card className="glass group overflow-hidden border-border/50 transition-all hover:border-gold/30 hover:shadow-lg hover:shadow-gold/5">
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
                        className="flex size-10 shrink-0 items-center justify-center rounded-xl transition-colors"
                        style={{ backgroundColor: `${card.color}15` }}
                      >
                        <Icon className="size-5" style={{ color: card.color }} />
                      </div>
                    </div>
                    <div className="flex items-center justify-between border-t border-border/30 pt-3">
                      <MiniSparkline data={card.sparkData} color={card.color} />
                      <span
                        className={`flex items-center gap-1 text-xs font-medium ${
                          card.trend === "up" ? "text-emerald-500" : "text-red-500"
                        }`}
                      >
                        {card.trend === "up" ? (
                          <TrendingUp className="size-3" />
                        ) : (
                          <TrendingDown className="size-3" />
                        )}
                        {card.trend === "up" ? t("analytics.rising") : t("analytics.falling")}
                      </span>
                    </div>
                  </CardContent>
                </Card>
              </motion.div>
            );
          })}
        </div>
      </motion.div>
    </div>
  );
}
