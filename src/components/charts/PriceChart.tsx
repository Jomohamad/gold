"use client";

import { useMemo, useState } from "react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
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

function formatEGP(value: number): string {
  if (value >= 1000) {
    return `${(value / 1000).toFixed(1)}k`;
  }
  return value.toFixed(0);
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{
    name?: string;
    value?: number;
    color?: string;
  }>;
  label?: string;
}

function CustomTooltip({ active, payload, label }: CustomTooltipProps) {
  if (!active || !payload?.length) return null;

  return (
    <div className="glass rounded-xl border border-border/50 px-4 py-3 shadow-2xl">
      <p className="mb-2 text-xs text-muted-foreground">{label}</p>
      <div className="space-y-1">
        {payload.map((entry: { name?: string; value?: number; color?: string }) => (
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
  const [visibleKarats, setVisibleKarats] = useState<Set<string>>(
    new Set(karats ?? ["21K", "24K"])
  );

  const activeKarats = karats ?? ["21K", "24K", "22K", "18K"];

  const chartData = useMemo(() => {
    if (data.length === 0) return [];

    const grouped = new Map<string, Record<string, number | string>>();

    const timestamps = data.map((item) => new Date(item.recorded_at).getTime());
    const minTs = Math.min(...timestamps);
    const maxTs = Math.max(...timestamps);
    const spanHours = (maxTs - minTs) / (1000 * 60 * 60);

    const fmt = spanHours < 48 ? "dd MMM HH:mm" : "dd MMM";

    for (const item of data) {
      const date = format(new Date(item.recorded_at), fmt, { locale: ar });
      if (!grouped.has(date)) {
        grouped.set(date, { date });
      }
      grouped.get(date)![item.karat] = item.sell_price;
    }

    return Array.from(grouped.values()).reverse();
  }, [data]);

  function toggleKarats(karat: string) {
    setVisibleKarats((prev) => {
      const next = new Set(prev);
      if (next.has(karat)) {
        if (next.size > 1) next.delete(karat);
      } else {
        next.add(karat);
      }
      return next;
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {activeKarats.map((karat) => {
          const colors = KARAT_COLORS[karat] ?? { stroke: "#888", fill: "#888" };
          const isActive = visibleKarats.has(karat);
          return (
            <button
              key={karat}
              onClick={() => toggleKarats(karat)}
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
              tickFormatter={formatEGP}
              tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
              axisLine={false}
              tickLine={false}
              width={50}
            />
            <Tooltip content={<CustomTooltip />} />
            <Legend
              formatter={(value: string) => KARAT_NAMES_AR[value] ?? value}
              wrapperStyle={{ fontSize: 12 }}
            />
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
                  />
                );
              })}
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
