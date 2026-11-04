"use client";

import { useMemo, useState } from "react";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { AlertTriangle, Loader2, TrendingDown, TrendingUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/contexts/language-context";
import { useNow } from "@/hooks/use-hydration";
import { directionTextClass, priceDirection } from "@/lib/price-direction";
import {
  COMPARE_PERIODS,
  buildCompareChart,
  buildCompareRow,
  periodByKey,
  type CompareItem,
  type CompareMode,
  type CompareRow,
} from "@/lib/compare";
import { cn } from "@/lib/utils";

/**
 * Shared price-history chart.
 *
 * This is the `/compare` chart engine extracted into one component so the
 * charts page, karat pages and the daily reports all draw the same way: numeric
 * time axis, forward-filled buckets between recorded samples, real tooltips and
 * no interpolated or invented values. A bucket always shows the last price that
 * was actually recorded at or before that time.
 */

const COLORS = ["#0071e3", "#3B82F6", "#10B981", "#F97316", "#A855F7", "#EF4444"];

export type PriceHistoryMode = Extract<CompareMode, "absolute" | "percent">;

function formatNumber(value: number | null, locale: string, digits = 2): string {
  if (value === null || !Number.isFinite(value)) return "—";
  return value.toLocaleString(locale, {
    maximumFractionDigits: digits,
    minimumFractionDigits: 0,
  });
}

function formatSigned(value: number | null, locale: string, digits = 2): string {
  if (value === null || !Number.isFinite(value)) return "—";
  return `${value > 0 ? "+" : ""}${formatNumber(value, locale, digits)}`;
}

function tickFormatterFor(periodMs: number, locale: string) {
  const withTime = periodMs <= 2 * 86_400_000;
  return (value: number) =>
    new Date(value).toLocaleString(locale, {
      month: withTime ? undefined : "short",
      day: withTime ? undefined : "numeric",
      hour: withTime ? "2-digit" : undefined,
      minute: withTime ? "2-digit" : undefined,
    });
}

function HistoryTooltip({
  active,
  payload,
  label,
  rows,
  mode,
  locale,
  lang,
}: {
  active?: boolean;
  payload?: Array<{ dataKey?: string | number; value?: number | null; color?: string }>;
  label?: number;
  rows: CompareRow[];
  mode: PriceHistoryMode;
  locale: string;
  lang: "ar" | "en";
}) {
  if (!active || !payload?.length || label === undefined) return null;
  const heading = new Date(label).toLocaleString(locale, {
    dateStyle: "medium",
    timeStyle: "short",
  });

  return (
    <div className="bg-card max-w-xs rounded-[12px] border border-border px-4 py-3 shadow-[0_10px_30px_-18px_rgba(0,0,0,0.25)]">
      <p className="mb-2 text-xs text-muted-foreground">{heading}</p>
      <div className="space-y-1.5">
        {payload.map((entry) => {
          const row = rows.find((candidate) => candidate.item.id === entry.dataKey);
          if (!row) return null;
          const value = entry.value ?? null;
          const rendered =
            value === null
              ? "—"
              : mode === "percent"
                ? `${formatSigned(value, locale, 2)}%`
                : `${formatNumber(value, locale, 2)} ${
                    lang === "ar" ? row.item.unit_ar : row.item.unit_en
                  }`;
          return (
            <div key={String(entry.dataKey)} className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                <span
                  className="size-2 rounded-full"
                  style={{ backgroundColor: entry.color ?? COLORS[0] }}
                />
                <span className="text-xs text-foreground/80">
                  {lang === "ar" ? row.item.label_ar : row.item.label_en}
                </span>
              </div>
              <span className="font-mono text-xs font-semibold text-[var(--apple-blue)]">{rendered}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export interface PriceHistoryChartProps {
  items: CompareItem[];
  mode?: PriceHistoryMode;
  onModeChange?: (mode: PriceHistoryMode) => void;
  /** Controlled period key ("24h", "7d", "30d", "90d", "1y"). */
  periodKey?: string;
  onPeriodChange?: (key: string) => void;
  defaultPeriod?: string;
  /**
   * Fixed absolute window, used by reports where the day is already known.
   * Disables the relative period controls and never extends beyond `end`.
   */
  fixedRange?: { start: number; end: number };
  height?: number;
  loading?: boolean;
  error?: boolean;
  onRetry?: () => void;
  showStats?: boolean;
  showPeriodControls?: boolean;
  latestTimestamp?: string | null;
  emptyMessage?: { ar: string; en: string };
  note?: { ar: string; en: string };
  className?: string;
}

function bucketMsForRange(ms: number): number {
  if (ms <= 2 * 3_600_000) return 15 * 60_000;
  if (ms <= 2 * 86_400_000) return 2 * 3_600_000;
  if (ms <= 8 * 86_400_000) return 12 * 3_600_000;
  if (ms <= 40 * 86_400_000) return 86_400_000;
  if (ms <= 100 * 86_400_000) return 3 * 86_400_000;
  return 7 * 86_400_000;
}

export default function PriceHistoryChart({
  items,
  mode: controlledMode,
  onModeChange,
  periodKey: controlledPeriod,
  onPeriodChange,
  defaultPeriod = "30d",
  fixedRange,
  height = 380,
  loading = false,
  error = false,
  onRetry,
  showStats = false,
  showPeriodControls = true,
  latestTimestamp,
  emptyMessage,
  note,
  className,
}: PriceHistoryChartProps) {
  const { lang, t } = useLanguage();
  const locale = lang === "ar" ? "ar-EG" : "en-US";

  const [innerPeriod, setInnerPeriod] = useState(defaultPeriod);
  const [innerMode, setInnerMode] = useState<PriceHistoryMode>("absolute");
  const periodKey = controlledPeriod ?? innerPeriod;
  const mode = controlledMode ?? innerMode;
  const fixedStart = fixedRange?.start ?? null;
  const fixedEnd = fixedRange?.end ?? null;
  const period = useMemo(() => {
    if (fixedStart !== null && fixedEnd !== null && fixedEnd > fixedStart) {
      const ms = fixedEnd - fixedStart;
      return { key: "fixed", ms, bucketMs: bucketMsForRange(ms) };
    }
    return periodByKey(periodKey);
  }, [fixedStart, fixedEnd, periodKey]);

  // `Date.now()` must not run during render: the server and the hydrating client
  // would produce different values and React would flag a hydration mismatch.
  // Start from the newest real observation (identical on both sides) and switch
  // to the wall clock after mount.
  const latestSample = useMemo(() => {
    let newest = 0;
    for (const item of items) {
      for (const point of item.points) {
        if (Number.isFinite(point.t) && point.t > newest) newest = point.t;
      }
      if (item.current && Number.isFinite(item.current.t) && item.current.t > newest) {
        newest = item.current.t;
      }
    }
    return newest;
  }, [items]);
  const now = useNow(60_000, 0);

  const effectiveNow =
    fixedEnd !== null && fixedEnd > (fixedStart ?? 0)
      ? fixedEnd
      : Math.max(now ?? 0, latestSample, 1);

  const rows = useMemo(
    () => items.map((item) => buildCompareRow(item, period, effectiveNow)),
    [items, period, effectiveNow]
  );

  const chartData = useMemo(
    () =>
      buildCompareChart(rows, period, effectiveNow, mode).map((point) => ({
        t: point.t,
        ...point.values,
      })),
    [rows, period, effectiveNow, mode]
  );

  const tickFormatter = useMemo(
    () => tickFormatterFor(period.ms, locale),
    [period.ms, locale]
  );

  const chartFormatter = (value: number) => {
    if (mode === "percent") return `${value > 0 ? "+" : ""}${formatNumber(value, locale, 1)}%`;
    return formatNumber(value, locale, 0);
  };

  const changePeriod = (key: string) => {
    if (controlledPeriod === undefined) setInnerPeriod(key);
    onPeriodChange?.(key);
  };

  const changeMode = (next: PriceHistoryMode) => {
    if (controlledMode === undefined) setInnerMode(next);
    onModeChange?.(next);
  };

  const single = rows.length === 1 ? rows[0] : null;
  const mixedUnits = new Set(items.map((item) => item.unit_en)).size > 1;

  if (error) {
    return (
      <div className={cn("flex flex-col items-center justify-center py-14 text-center", className)}>
        <AlertTriangle className="mb-3 size-8 text-red-400" />
        <p className="font-medium text-red-400">
          {lang === "ar" ? "تعذّر تحميل بيانات المخطط" : "Could not load chart data"}
        </p>
        <p className="mt-1 max-w-md text-sm text-muted-foreground">
          {lang === "ar"
            ? "لم نعرض أي أرقام بديلة. أعد المحاولة لجلب السجل الفعلي."
            : "No substitute numbers are shown. Retry to load the actual history."}
        </p>
        {onRetry && (
          <Button variant="outline" size="sm" className="mt-4" onClick={onRetry}>
            {t("common.retry")}
          </Button>
        )}
      </div>
    );
  }

  if (loading && items.length === 0) {
    return (
      <div
        className={cn("flex items-center justify-center gap-2 py-16 text-sm text-muted-foreground", className)}
        aria-live="polite"
      >
        <Loader2 className="size-5 animate-spin text-[var(--apple-blue)]" />
        {t("common.loading")}
      </div>
    );
  }

  if (items.length === 0 || chartData.length === 0) {
    return (
      <div className={cn("flex flex-col items-center justify-center py-14 text-center", className)}>
        <TrendingUp className="mb-2 size-8 text-muted-foreground/50" />
        <p className="text-sm text-muted-foreground">
          {emptyMessage
            ? lang === "ar"
              ? emptyMessage.ar
              : emptyMessage.en
            : t("charts.noData")}
        </p>
        {note && (
          <p className="mt-2 max-w-md text-xs text-muted-foreground/70">
            {lang === "ar" ? note.ar : note.en}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className={cn("space-y-4", className)}>
      {showPeriodControls && !fixedRange && (
        <div className="flex flex-wrap items-center gap-2">
          {COMPARE_PERIODS.map((entry) => (
            <button
              key={entry.key}
              type="button"
              onClick={() => changePeriod(entry.key)}
              aria-pressed={periodKey === entry.key}
              className={cn(
                "rounded-lg px-3 py-1.5 text-xs font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
                periodKey === entry.key
                  ? "bg-[var(--apple-pricing-blue)] text-white "
                  : "bg-card text-muted-foreground hover:text-foreground"
              )}
            >
              {t(`compare.period${entry.key}`)}
            </button>
          ))}
          <span className="mx-1 hidden h-4 w-px bg-border sm:block" />
          {(
            [
              ["absolute", lang === "ar" ? "القيمة" : "Price"],
              ["percent", lang === "ar" ? "نسبة %" : "Percent"],
            ] as Array<[PriceHistoryMode, string]>
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => changeMode(value)}
              aria-pressed={mode === value}
              className={cn(
                "rounded-lg px-3 py-1.5 text-xs font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
                mode === value
                  ? "border border-[var(--apple-blue)]/40 bg-secondary text-[var(--apple-blue)]"
                  : "border border-border text-muted-foreground hover:text-foreground"
              )}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {mixedUnits && mode === "absolute" && (
        <p className="flex items-start gap-2 rounded-lg border border-amber-500/20 bg-amber-500/5 px-3 py-2 text-xs text-amber-600 dark:text-amber-400">
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
          {lang === "ar"
            ? "العناصر المختارة بوحدات مختلفة؛ استخدم عرض النسبة لمقارنتها مباشرة."
            : "The selected items use different units; use percent mode to compare them directly."}
        </p>
      )}

      {showStats && single && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-border bg-card p-3">
            <p className="text-[11px] text-muted-foreground">
              {lang === "ar" ? "آخر سعر مسجّل" : "Latest recorded price"}
            </p>
            <p className="mt-0.5 font-mono text-[17px] leading-snug font-semibold tracking-[-0.02em] text-[var(--apple-blue)]">
              {formatNumber(single.end?.v ?? null, locale, 2)}{" "}
              <span className="text-xs font-normal text-muted-foreground">
                {lang === "ar" ? single.item.unit_ar : single.item.unit_en}
              </span>
            </p>
            {latestTimestamp && (
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                {new Date(latestTimestamp).toLocaleString(locale, {
                  dateStyle: "medium",
                  timeStyle: "short",
                })}
              </p>
            )}
          </div>
          <div className="rounded-xl border border-border bg-card p-3">
            <p className="text-[11px] text-muted-foreground">
              {t("compare.change")} ·{" "}
              {period.key === "fixed"
                ? lang === "ar"
                  ? "فترة التقرير"
                  : "Report range"
                : t(`compare.period${period.key}`)}
            </p>
            <p
              className={cn(
                "mt-0.5 flex items-center gap-1 font-mono text-[17px] leading-snug font-semibold tracking-[-0.02em]",
                directionTextClass(priceDirection(single.change))
              )}
            >
              {priceDirection(single.change) === "up" ? (
                <TrendingUp className="size-4" />
              ) : priceDirection(single.change) === "down" ? (
                <TrendingDown className="size-4" />
              ) : null}
              {formatSigned(single.change, locale, 2)}
            </p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              {formatSigned(single.changePct, locale, 2)}%
            </p>
          </div>
          <div className="rounded-xl border border-border bg-card p-3">
            <p className="text-[11px] text-muted-foreground">{t("compare.low")}</p>
            <p className="mt-0.5 font-mono text-[17px] leading-snug font-semibold tracking-[-0.02em] text-foreground">
              {formatNumber(single.low, locale, 2)}
            </p>
          </div>
          <div className="rounded-xl border border-border bg-card p-3">
            <p className="text-[11px] text-muted-foreground">{t("compare.high")}</p>
            <p className="mt-0.5 font-mono text-[17px] leading-snug font-semibold tracking-[-0.02em] text-foreground">
              {formatNumber(single.high, locale, 2)}
            </p>
          </div>
        </div>
      )}

      {single?.baselinePartial && single.samples > 0 && (
        <p className="text-[11px] text-muted-foreground">{t("compare.partialBaseline")}</p>
      )}

      <div className="w-full" style={{ height }} dir="ltr">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={chartData} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" opacity={0.3} />
            <XAxis
              dataKey="t"
              type="number"
              domain={["dataMin", "dataMax"]}
              tickFormatter={tickFormatter}
              tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
              axisLine={false}
              tickLine={false}
              minTickGap={24}
            />
            <YAxis
              tickFormatter={chartFormatter}
              tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
              axisLine={false}
              tickLine={false}
              width={68}
            />
            <Tooltip
              content={<HistoryTooltip rows={rows} mode={mode} locale={locale} lang={lang} />}
            />
            <Legend
              formatter={(value: string) => {
                const row = rows.find((candidate) => candidate.item.id === value);
                return row ? (lang === "ar" ? row.item.label_ar : row.item.label_en) : value;
              }}
              wrapperStyle={{ fontSize: 12 }}
            />
            {rows.map((row, index) => (
              <Line
                key={row.item.id}
                type="monotone"
                dataKey={row.item.id}
                name={row.item.id}
                stroke={COLORS[index % COLORS.length]}
                strokeWidth={2}
                dot={chartData.length <= 4}
                activeDot={{ r: 4 }}
                connectNulls={false}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>

      {note && (
        <p className="text-[11px] leading-relaxed text-muted-foreground">
          {lang === "ar" ? note.ar : note.en}
        </p>
      )}
    </div>
  );
}
