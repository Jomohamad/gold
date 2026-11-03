"use client";

import { useMemo, useState } from "react";
import { BarChart3, Info, Minus, TrendingDown, TrendingUp } from "lucide-react";
import PriceHistoryChart from "@/components/charts/price-history-chart";
import { Card, CardContent } from "@/components/ui/card";
import { useLanguage } from "@/contexts/language-context";
import { parseTimestamp, type DailyReportData, type ReportChartSeries } from "@/lib/daily-report-core";
import type { CompareItem } from "@/lib/compare";
import { cn } from "@/lib/utils";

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

function unitLabels(series: ReportChartSeries): { ar: string; en: string } {
  if (series.unit === "currency") return { ar: "ج.م لكل وحدة", en: "EGP per unit" };
  if (series.unit === "coin") return { ar: "ج.م لكل قطعة", en: "EGP per coin" };
  return { ar: "ج.م لكل جرام", en: "EGP per gram" };
}

function toCompareItem(series: ReportChartSeries): CompareItem {
  const unit = unitLabels(series);
  return {
    id: `report:${series.unit}:${series.key}`,
    kind: series.unit === "currency" ? "currency" : "gold",
    ref: series.key,
    label_ar: series.name_ar,
    label_en: series.name_en,
    unit_ar: unit.ar,
    unit_en: unit.en,
    points: series.points,
  };
}

function StatusPill({
  status,
  isAr,
}: {
  status: "exact" | "previous" | "missing";
  isAr: boolean;
}) {
  const label =
    status === "exact"
      ? isAr
        ? "رصد يوم التقرير"
        : "Report-day observation"
      : status === "previous"
        ? isAr
          ? "آخر رصد متاح"
          : "Latest available"
        : isAr
          ? "غير متاح"
          : "Unavailable";
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold",
        status === "exact"
          ? "bg-emerald-500/10 text-emerald-500"
          : status === "previous"
            ? "bg-amber-500/10 text-amber-500"
            : "bg-red-500/10 text-red-400"
      )}
    >
      {label}
    </span>
  );
}

/**
 * Chart and currency facts for a stored daily report.
 *
 * The series come from `daily_market_reports.data_json`, which only stores real
 * price-history rows and real provider snapshots. If an older report has no
 * series, this renders nothing rather than inventing a chart.
 */
export function ReportChartSection({ report }: { report: DailyReportData }) {
  const { lang } = useLanguage();
  const isAr = lang === "ar";
  const locale = isAr ? "ar-EG" : "en-US";

  const series = useMemo(() => report.chart_series ?? [], [report.chart_series]);
  const priceSeries = useMemo(() => series.filter((entry) => entry.unit !== "currency"), [series]);
  const currencySeries = useMemo(
    () => series.filter((entry) => entry.unit === "currency"),
    [series]
  );

  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const selected =
    series.find((entry) => `${entry.unit}:${entry.key}` === selectedKey) ??
    priceSeries[0] ??
    currencySeries[0] ??
    null;

  const start = parseTimestamp(report.range.start);
  const end = parseTimestamp(report.range.end);
  const reportRange = start !== null && end !== null && end > start ? { start, end } : undefined;

  const currencies = report.currency_metrics ?? [];
  const lastPoint = selected?.points[selected.points.length - 1] ?? null;

  // Gold series are intraday readings, so they use the report day itself.
  // Currency series are daily provider snapshots, so their chart covers the
  // stored snapshot window ending on the report day; with fewer than two
  // observations there is nothing honest to draw.
  const chartRange =
    !selected
      ? undefined
      : selected.unit !== "currency"
        ? reportRange
        : selected.points.length >= 2
          ? {
              start: selected.points[0].t,
              end: Math.max(end ?? selected.points[selected.points.length - 1].t, lastPoint?.t ?? 0),
            }
          : undefined;

  if (series.length === 0 && currencies.length === 0) return null;

  return (
    <Card className="bg-card overflow-hidden border-border">
      <CardContent className="space-y-4 p-6">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-[17px] leading-snug font-semibold tracking-[-0.02em] text-foreground">
              <BarChart3 className="size-5 text-[var(--apple-blue)]" />
              {isAr ? "حركة الأسعار المسجلة" : "Recorded price movement"}
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">
              {isAr
                ? `فترة التقرير: ${new Date(report.range.start).toLocaleString(locale, {
                    dateStyle: "medium",
                    timeStyle: "short",
                  })} — ${new Date(report.range.end).toLocaleString(locale, {
                    dateStyle: "medium",
                    timeStyle: "short",
                  })} بتوقيت القاهرة`
                : `Report range: ${new Date(report.range.start).toLocaleString(locale, {
                    dateStyle: "medium",
                    timeStyle: "short",
                  })} — ${new Date(report.range.end).toLocaleString(locale, {
                    dateStyle: "medium",
                    timeStyle: "short",
                  })} (Africa/Cairo)`}
            </p>
          </div>
          <span
            className={cn(
              "rounded-full px-2.5 py-1 text-[11px] font-semibold",
              report.status === "complete"
                ? "bg-emerald-500/10 text-emerald-500"
                : "bg-amber-500/10 text-amber-500"
            )}
          >
            {report.status === "complete"
              ? isAr
                ? "تقرير كامل"
                : "Complete report"
              : isAr
                ? "تقرير جزئي"
                : "Partial report"}
          </span>
        </div>

        {series.length > 0 && selected && (
          <>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label={isAr ? "اختيار السلسلة" : "Choose series"}>
              {[
                ...(priceSeries.length > 0
                  ? [{ title: isAr ? "الذهب" : "Gold", items: priceSeries }]
                  : []),
                ...(currencySeries.length > 0
                  ? [{ title: isAr ? "العملات" : "Currencies", items: currencySeries }]
                  : []),
              ].map((group) => (
                <div key={group.title} className="flex flex-wrap items-center gap-1.5">
                  <span className="px-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground/70">
                    {group.title}
                  </span>
                  {group.items.map((entry) => {
                    const key = `${entry.unit}:${entry.key}`;
                    const active = selected === entry;
                    return (
                      <button
                        key={key}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setSelectedKey(key)}
                        className={cn(
                          "rounded-full px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
                          active
                            ? "bg-[var(--apple-pricing-blue)] text-white"
                            : "bg-muted/60 text-muted-foreground hover:text-foreground"
                        )}
                      >
                        {isAr ? entry.name_ar : entry.name_en}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>

            {chartRange ? (
              <PriceHistoryChart
                items={[toCompareItem(selected)]}
                fixedRange={chartRange}
                showStats
                showPeriodControls={false}
                height={300}
                latestTimestamp={lastPoint ? new Date(lastPoint.t).toISOString() : report.last_at}
                note={
                  selected.unit === "currency"
                    ? {
                        ar: "سلسلة العملة مبنية على لقطات يومية مخزّنة من مزوّد سعر الصرف، وليست قراءات داخل اليوم. الأيام غير الموجودة لا تُقدَّر.",
                        en: "The currency series is built from stored daily snapshots of the exchange-rate provider, not intraday readings. Missing days are not estimated.",
                      }
                    : {
                        ar: "يعرض المخطط القراءات الفعلية المسجلة فقط داخل فترة التقرير، دون قيم تقديرية. الخط بين القراءات يصل آخر قيمة مسجلة، وليس سعرًا جديدًا.",
                        en: "The chart shows only actual readings recorded inside the report range, with no estimated values. The line carries the last recorded value forward; it is not a new price.",
                      }
                }
                emptyMessage={{
                  ar: "لا توجد قراءات كافية لرسم مخطط لهذا العنصر.",
                  en: "Not enough recorded readings to draw a chart for this item.",
                }}
              />
            ) : (
              <p className="rounded-lg border border-border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
                {isAr
                  ? "لا توجد لقطتان يوميتان على الأقل لهذه العملة، لذلك لا يُرسم مخطط بدلًا من رسم خط من نقطة واحدة."
                  : "Fewer than two daily observations exist for this currency, so no chart is drawn instead of drawing a line from a single point."}
              </p>
            )}
          </>
        )}

        {currencies.length > 0 && (
          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-foreground">
              {isAr ? "أسعار العملات مقابل الجنيه المصري" : "Currency rates against the Egyptian pound"}
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] text-sm">
                <thead>
                  <tr className="border-b border-border text-start text-[11px] uppercase tracking-wide text-muted-foreground">
                    <th className="py-2 text-start font-medium">{isAr ? "العملة" : "Currency"}</th>
                    <th className="py-2 text-start font-medium">{isAr ? "السعر (ج.م)" : "Rate (EGP)"}</th>
                    <th className="py-2 text-start font-medium">{isAr ? "الرصد" : "Observation"}</th>
                    <th className="py-2 text-start font-medium">{isAr ? "التغير" : "Change"}</th>
                  </tr>
                </thead>
                <tbody>
                  {currencies.map((metric) => (
                    <tr key={metric.code} className="border-b border-border last:border-0">
                      <td className="py-2 pe-3">
                        <span className="font-medium text-foreground" dir="ltr">
                          {metric.code}
                        </span>
                        <span className="ms-2 text-xs text-muted-foreground">
                          {isAr ? metric.name_ar : metric.name_en}
                        </span>
                      </td>
                      <td className="py-2 pe-3 font-mono text-foreground" dir="ltr">
                        {formatNumber(metric.rate, locale, 4)}
                      </td>
                      <td className="py-2 pe-3">
                        <div className="flex flex-col gap-1">
                          <StatusPill status={metric.status} isAr={isAr} />
                          {metric.observed_on && (
                            <span className="text-[11px] text-muted-foreground">
                              {metric.observed_on}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-2">
                        {metric.change === null ? (
                          <span className="text-muted-foreground">—</span>
                        ) : (
                          <span
                            className={cn(
                              "inline-flex items-center gap-1 font-mono text-xs font-semibold",
                              metric.change > 0
                                ? "text-emerald-500"
                                : metric.change < 0
                                  ? "text-red-500"
                                  : "text-muted-foreground"
                            )}
                            dir="ltr"
                          >
                            {metric.change > 0 ? (
                              <TrendingUp className="size-3.5" />
                            ) : metric.change < 0 ? (
                              <TrendingDown className="size-3.5" />
                            ) : (
                              <Minus className="size-3.5" />
                            )}
                            {formatSigned(metric.change, locale, 4)}
                            {metric.change_pct !== null && (
                              <span className="text-muted-foreground">
                                ({formatSigned(metric.change_pct, locale, 2)}%)
                              </span>
                            )}
                          </span>
                        )}
                        {metric.previous_on && (
                          <div className="mt-0.5 text-[10px] text-muted-foreground">
                            {isAr ? "مقارنة بـ" : "vs"} {metric.previous_on}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        <p className="flex items-start gap-2 rounded-lg border border-border bg-muted/30 px-3 py-2 text-[11px] leading-relaxed text-muted-foreground">
          <Info className="mt-0.5 size-3.5 shrink-0" />
          {isAr
            ? "الأسعار المعروضة وقائع مسجلة، وليست توقعات. لا تُملأ الأيام أو الساعات المفقودة بأرقام تقديرية. راجع نص التقرير للفصل بين الوقائع والقراءة التحليلية."
            : "The figures shown are recorded facts, not forecasts. Missing days or hours are not filled with estimated numbers. See the report text for the separation between facts and interpretation."}
        </p>
      </CardContent>
    </Card>
  );
}
