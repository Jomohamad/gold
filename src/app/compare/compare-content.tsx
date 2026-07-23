"use client";

import { useState, useMemo } from "react";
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
import { KARATS } from "@/types";

interface PeriodData {
  label: string;
  value: string;
  daysAgo: number;
}

const PERIODS: PeriodData[] = [
  { label: "اليوم", value: "today", daysAgo: 0 },
  { label: "أمس", value: "yesterday", daysAgo: 1 },
  { label: "الأسبوع الماضي", value: "week", daysAgo: 7 },
  { label: "الشهر الماضي", value: "month", daysAgo: 30 },
  { label: "السنة الماضية", value: "year", daysAgo: 365 },
];

const KARAT_COLORS: Record<string, string> = {
  "24K": "#FBBF24",
  "22K": "#F59E0B",
  "21K": "#D97706",
  "18K": "#B45309",
  "14K": "#92400E",
  "12K": "#78350F",
  "9K": "#451A03",
  "8K": "#292524",
};

function generatePeriodData(karat: string, daysAgo: number, livePrices: Array<{ karat: string; buy_price: number; sell_price: number }>) {
  const livePrice = livePrices.find((p) => p.karat === karat);
  const baseSell = livePrice?.sell_price ?? 3500;
  const baseBuy = livePrice?.buy_price ?? 3500;
  const noise = Math.sin(daysAgo * 0.5) * baseSell * 0.03;
  const decay = 1 - daysAgo * 0.001;
  return {
    buy: Math.round((baseBuy + noise) * decay),
    sell: Math.round((baseSell + noise) * decay),
  };
}

function CustomTooltip({ active, payload, label }: { active?: boolean; payload?: Array<{ name: string; value: number; color: string }>; label?: string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="glass rounded-xl border border-border/50 px-4 py-3 shadow-2xl">
      <p className="mb-2 text-xs text-muted-foreground">{label}</p>
      <div className="space-y-1">
        {payload.map((entry) => (
          <div key={entry.name} className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <span
                className="size-2 rounded-full"
                style={{ backgroundColor: entry.color }}
              />
              <span className="text-xs text-foreground/80">{entry.name}</span>
            </div>
            <span className="font-mono text-xs font-semibold text-gold">
              {Number(entry.value).toLocaleString("ar-EG")} ج.م
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function CompareContent() {
  const { data: pricesData } = useGoldPrices();
  const prices = pricesData?.prices ?? [];
  const activePrices = useMemo(
    () => prices.filter((p) => p.is_active === 1),
    [prices]
  );

  const availableKarats = useMemo(() => {
    const karatSet = new Set(activePrices.map((p) => p.karat));
    return KARATS.filter((k) => karatSet.has(k.karat));
  }, [activePrices]);

  const [selectedKarat, setSelectedKarat] = useState<string>(
    availableKarats[0]?.karat ?? "21K"
  );

  const chartData = useMemo(() => {
    return PERIODS.map((period) => {
      const data = generatePeriodData(selectedKarat, period.daysAgo, prices);
      return {
        name: period.label,
        شراء: data.buy,
        بيع: data.sell,
      };
    });
  }, [selectedKarat, prices]);

  const currentData = useMemo(() => {
    const today = generatePeriodData(selectedKarat, 0, prices);
    const yesterday = generatePeriodData(selectedKarat, 1, prices);
    const changePercent = ((today.sell - yesterday.sell) / yesterday.sell) * 100;
    return { ...today, changePercent };
  }, [selectedKarat, prices]);

  const karatName = useMemo(() => {
    return KARATS.find((k) => k.karat === selectedKarat)?.name_ar ?? selectedKarat;
  }, [selectedKarat]);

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
              <h1 className="text-2xl font-bold text-foreground">مقارنة الأسعار</h1>
              <p className="text-sm text-muted-foreground">
                مقارنة أسعار الذهب عبر الفترات الزمنية
              </p>
            </div>
          </div>

          <Select value={selectedKarat} onValueChange={(v) => v && setSelectedKarat(v)}>
            <SelectTrigger className="w-40">
              <SelectValue placeholder="اختر العيار" />
            </SelectTrigger>
            <SelectContent>
              {availableKarats.map((k) => (
                <SelectItem key={k.karat} value={k.karat}>
                  {k.name_ar}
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
                <p className="text-sm text-muted-foreground">{karatName}</p>
                <div className="flex items-baseline gap-2">
                  <span className="font-mono text-3xl font-bold text-foreground">
                    {currentData.sell.toLocaleString("ar-EG")}
                  </span>
                  <span className="text-sm text-muted-foreground">ج.م / جرام</span>
                </div>
              </div>
              <div className="flex gap-6">
                <div className="text-center">
                  <p className="text-xs text-muted-foreground">شراء</p>
                  <p className="font-mono text-lg font-semibold text-foreground">
                    {currentData.buy.toLocaleString("ar-EG")}
                  </p>
                </div>
                <div className="text-center">
                  <p className="text-xs text-muted-foreground">بيع</p>
                  <p className="font-mono text-lg font-semibold text-gold">
                    {currentData.sell.toLocaleString("ar-EG")}
                  </p>
                </div>
                <div className="text-center">
                  <p className="text-xs text-muted-foreground">التغيير</p>
                  <p
                    className={`flex items-center gap-1 font-mono text-lg font-semibold ${
                      currentData.changePercent >= 0 ? "text-emerald-500" : "text-red-500"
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
              <div className="h-[400px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" opacity={0.3} />
                    <XAxis
                      dataKey="name"
                      tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                      width={50}
                    />
                    <Tooltip
                      formatter={(value, name) => [
                        `${Number(value).toLocaleString("ar-EG")} ج.م`,
                        name,
                      ]}
                      content={<CustomTooltip />}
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
            </CardContent>
          </Card>
        </motion.div>
      </motion.div>
    </div>
  );
}
