"use client";

import { useMemo, useState, useCallback } from "react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from "recharts";
import { format } from "date-fns";
import { ar } from "date-fns/locale";
import type { PriceHistory } from "@/types";

const KARAT_COLORS: Record<string, { stroke: string; fill: string }> = {
  "24K": { stroke: "#FBBF24", fill: "#FBBF24" },
  "22K": { stroke: "#F59E0B", fill: "#F59E0B" },
  "21K": { stroke: "#D97706", fill: "#D97706" },
  "18K": { stroke: "#B45309", fill: "#B45309" },
};

const KARAT_NAMES_AR: Record<string, string> = {
  "24K": "عيار 24",
  "22K": "عيار 22",
  "21K": "عيار 21",
  "18K": "عيار 18",
};

interface ChartPoint {
  ts: number;
  date: string;
  [karat: string]: string | number;
}

function cleanHistory(items: PriceHistory[]): ChartPoint[] {
  const byKarat = new Map<string, PriceHistory[]>();

  for (const item of items) {
    if (
      !item.karat ||
      typeof item.sell_price !== "number" ||
      !isFinite(item.sell_price) ||
      item.sell_price <= 0 ||
      !item.recorded_at
    ) {
      continue;
    }
    const arr = byKarat.get(item.karat) ?? [];
    arr.push(item);
    byKarat.set(item.karat, arr);
  }

  const allTimestamps = new Set<number>();
  for (const arr of byKarat.values()) {
    for (const item of arr) {
      allTimestamps.add(Math.floor(new Date(item.recorded_at).getTime() / 60_000) * 60_000);
    }
  }

  const sortedTs = Array.from(allTimestamps).sort((a, b) => a - b);

  const pointsMap = new Map<number, ChartPoint>();
  for (const ts of sortedTs) {
    pointsMap.set(ts, { ts, date: "" });
  }

  for (const [karat, arr] of byKarat) {
    const minuteMap = new Map<number, PriceHistory>();
    for (const item of arr) {
      const ts = Math.floor(new Date(item.recorded_at).getTime() / 60_000) * 60_000;
      const existing = minuteMap.get(ts);
      if (!existing || new Date(item.recorded_at).getTime() > new Date(existing.recorded_at).getTime()) {
        minuteMap.set(ts, item);
      }
    }

    const entries = Array.from(minuteMap.entries()).sort((a, b) => a[0] - b[0]);
    const validEntries = entries.filter(
      ([, item]) => typeof item.sell_price === "number" && isFinite(item.sell_price) && item.sell_price > 0
    );

    for (let i = 0; i < validEntries.length; i++) {
      const [ts, item] = validEntries[i];
      const point = pointsMap.get(ts);
      if (point) {
        point[karat] = Math.round(item.sell_price * 100) / 100;
      }
    }

    for (let i = 0; i < validEntries.length - 1; i++) {
      const [tsA] = validEntries[i];
      const [tsB] = validEntries[i + 1];
      const valA = validEntries[i][1].sell_price;
      const valB = validEntries[i + 1][1].sell_price;

      const gapMs = tsB - tsA;
      if (gapMs > 120_000) {
        const gapMinutes = gapMs / 60_000;
        const maxInterpolate = Math.min(Math.floor(gapMinutes / 60), 24);
        for (let m = 1; m <= maxInterpolate; m++) {
          const interpTs = tsA + m * 3_600_000;
          if (interpTs >= tsB) break;
          const t = m * 3_600_000 / gapMs;
          const interpVal = Math.round((valA + (valB - valA) * t) * 100) / 100;
          const point = pointsMap.get(interpTs);
          if (point && point[karat] === undefined) {
            point[karat] = interpVal;
          }
        }
      }
    }
  }

  const spanHours = sortedTs.length >= 2
    ? (sortedTs[sortedTs.length - 1] - sortedTs[0]) / 3_600_000
    : 0;
  const fmt = spanHours < 48 ? "dd MMM HH:mm" : "dd MMM";

  const result: ChartPoint[] = [];
  for (const ts of sortedTs) {
    const point = pointsMap.get(ts)!;
    point.date = format(new Date(ts), fmt, { locale: ar });
    const hasAnyValue = Object.keys(point).some(
      (k) => k !== "ts" && k !== "date" && typeof point[k] === "number"
    );
    if (hasAnyValue) {
      result.push(point);
    }
  }

  return result;
}

function computeYDomain(data: ChartPoint[], karats: string[]): [number, number] {
  let min = Infinity;
  let max = -Infinity;

  for (const point of data) {
    for (const karat of karats) {
      const val = point[karat];
      if (typeof val === "number" && isFinite(val)) {
        if (val < min) min = val;
        if (val > max) max = val;
      }
    }
  }

  if (!isFinite(min) || !isFinite(max)) return [0, 100];

  const padding = (max - min) * 0.005 || max * 0.005 || 1;
  return [Math.max(0, min - padding), max + padding];
}

function formatEGP(value: number): string {
  if (value >= 1000) {
    return `${(value / 1000).toFixed(1)}k`;
  }
  return value.toFixed(0);
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{ name?: string; value?: number; color?: string }>;
  label?: string;
}

function CustomTooltip({ active, payload, label }: CustomTooltipProps) {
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
              <span className="text-xs text-foreground/80">
                {KARAT_NAMES_AR[entry.name ?? ""] ?? entry.name}
              </span>
            </div>
            <span className="font-mono text-xs font-semibold text-gold">
              {entry.value?.toLocaleString("ar-EG")} ج.م
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

interface PriceChartProps {
  data: PriceHistory[];
  karats?: string[];
}

export default function PriceChart({ data, karats }: PriceChartProps) {
  const activeKarats = useMemo(() => karats ?? ["21K", "24K", "22K", "18K"], [karats]);

  const [visibleKarats, setVisibleKarats] = useState<Set<string>>(
    () => new Set(karats ?? ["21K", "24K"])
  );

  const chartData = useMemo(() => cleanHistory(data), [data]);
  const yDomain = useMemo(() => computeYDomain(chartData, activeKarats), [chartData, activeKarats]);

  const toggleKarats = useCallback((karat: string) => {
    setVisibleKarats((prev) => {
      const next = new Set(prev);
      if (next.has(karat)) {
        if (next.size > 1) next.delete(karat);
      } else {
        next.add(karat);
      }
      return next;
    });
  }, []);

  if (chartData.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-16">
        <p className="text-muted-foreground">No historical data available</p>
      </div>
    );
  }

  if (chartData.length === 1) {
    const point = chartData[0];
    return (
      <div className="space-y-4">
        <KaratoToggle activeKarats={activeKarats} visibleKarats={visibleKarats} onToggle={toggleKarats} />
        <div className="flex flex-col items-center justify-center py-16">
          <p className="text-sm text-muted-foreground mb-2">{point.date}</p>
          {activeKarats.filter((k) => visibleKarats.has(k)).map((karat) => {
            const val = point[karat];
            if (typeof val !== "number") return null;
            const colors = KARAT_COLORS[karat] ?? { stroke: "#888", fill: "#888" };
            return (
              <div key={karat} className="flex items-center gap-3 mt-2">
                <span className="size-3 rounded-full" style={{ backgroundColor: colors.stroke }} />
                <span className="text-sm text-foreground">{KARAT_NAMES_AR[karat] ?? karat}</span>
                <span className="font-mono font-semibold text-gold">{val.toLocaleString("ar-EG")} ج.م</span>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <KaratoToggle activeKarats={activeKarats} visibleKarats={visibleKarats} onToggle={toggleKarats} />

      <div className="h-[400px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={chartData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
            <defs>
              {activeKarats.map((karat) => {
                const colors = KARAT_COLORS[karat] ?? { stroke: "#888", fill: "#888" };
                return (
                  <linearGradient key={karat} id={`gradient-${karat}`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={colors.fill} stopOpacity={0.3} />
                    <stop offset="95%" stopColor={colors.fill} stopOpacity={0} />
                  </linearGradient>
                );
              })}
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" opacity={0.3} />
            <XAxis
              dataKey="date"
              tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              domain={yDomain}
              tickFormatter={formatEGP}
              tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
              axisLine={false}
              tickLine={false}
              width={50}
            />
            <Tooltip content={<CustomTooltip />} />
            {activeKarats
              .filter((karat) => visibleKarats.has(karat))
              .map((karat) => {
                const colors = KARAT_COLORS[karat] ?? { stroke: "#888", fill: "#888" };
                return (
                  <Area
                    key={karat}
                    type="monotone"
                    dataKey={karat}
                    stroke={colors.stroke}
                    strokeWidth={2}
                    fill={`url(#gradient-${karat})`}
                    dot={false}
                    activeDot={{ r: 4, stroke: colors.stroke, strokeWidth: 2 }}
                    connectNulls
                    animationDuration={300}
                  />
                );
              })}
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

function KaratoToggle({
  activeKarats,
  visibleKarats,
  onToggle,
}: {
  activeKarats: string[];
  visibleKarats: Set<string>;
  onToggle: (karat: string) => void;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {activeKarats.map((karat) => {
        const colors = KARAT_COLORS[karat] ?? { stroke: "#888", fill: "#888" };
        const isActive = visibleKarats.has(karat);
        return (
          <button
            key={karat}
            onClick={() => onToggle(karat)}
            className={`flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium transition-all ${
              isActive
                ? "border-gold/40 bg-gold/10 text-gold"
                : "border-border/50 bg-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            <span
              className="size-2 rounded-full"
              style={{ backgroundColor: isActive ? colors.stroke : "currentColor", opacity: isActive ? 1 : 0.4 }}
            />
            {KARAT_NAMES_AR[karat] ?? karat}
          </button>
        );
      })}
    </div>
  );
}
