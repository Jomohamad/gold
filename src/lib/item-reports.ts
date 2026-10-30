import { COINS, CURRENCIES, KARATS } from "@/types";
import { ensureInitialized, getDb } from "@/lib/db";
import { getDailyMarketReport } from "@/lib/daily-report";
import {
  isValidDateKey,
  type CurrencyMetric,
  type DailyReportData,
  type MetricSummary,
  type MissingMetric,
  type ReportChartSeries,
} from "@/lib/daily-report-core";

/**
 * Per-item daily reports.
 *
 * The cron creates one combined report per Cairo day (`daily_market_reports`)
 * and one combined news article. These helpers derive a separate, stable page
 * for every supported karat, coin and currency from that same stored payload.
 * Nothing is regenerated and no second article is inserted, so the cron stays
 * idempotent and an item page can never disagree with the combined report.
 *
 * A page only renders a number that exists in the stored report. When a metric
 * has no observation for that day the page says so instead of carrying a
 * previous price forward.
 */

export type ItemReportKind = "gold" | "currency";

export interface ItemReportMeta {
  kind: ItemReportKind;
  /** Stable key used by the report payload (`21K`, `pound`, `USD`). */
  key: string;
  name_ar: string;
  name_en: string;
  unit_ar: string;
  unit_en: string;
  /** Canonical public page for the underlying item. */
  href: string;
}

const GOLD_ITEMS: ItemReportMeta[] = [
  ...KARATS.map((entry) => ({
    kind: "gold" as const,
    key: entry.karat,
    name_ar: entry.name_ar,
    name_en: entry.name_en,
    unit_ar: "جرام",
    unit_en: "gram",
    href: `/item/${entry.karat}`,
  })),
  ...COINS.map((entry) => ({
    kind: "gold" as const,
    key: entry.karat,
    name_ar: entry.name_ar,
    name_en: entry.name_en,
    unit_ar: "قطعة",
    unit_en: "coin",
    href: `/item/${entry.karat}`,
  })),
  {
    kind: "gold",
    key: "silver",
    name_ar: "الفضة",
    name_en: "Silver",
    unit_ar: "جرام",
    unit_en: "gram",
    href: "/charts",
  },
];

const CURRENCY_ITEMS: ItemReportMeta[] = CURRENCIES.map((entry) => ({
  kind: "currency" as const,
  key: entry.code,
  name_ar: entry.name_ar,
  name_en: entry.name_en,
  unit_ar: "وحدة",
  unit_en: "unit",
  href: `/currency/${entry.code}`,
}));

const GOLD_BY_KEY = new Map(GOLD_ITEMS.map((item) => [item.key.toLowerCase(), item]));
const CURRENCY_BY_KEY = new Map(CURRENCY_ITEMS.map((item) => [item.key.toUpperCase(), item]));

function decodeKey(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function findItemMeta(kind: ItemReportKind, key: string): ItemReportMeta | null {
  const decoded = decodeKey(key);
  if (kind === "gold") return GOLD_BY_KEY.get(decoded.toLowerCase()) ?? null;
  return CURRENCY_BY_KEY.get(decoded.toUpperCase()) ?? null;
}

export function allItemMeta(kind: ItemReportKind): ItemReportMeta[] {
  return kind === "gold" ? GOLD_ITEMS : CURRENCY_ITEMS;
}

export function itemReportPath(kind: ItemReportKind, key: string, dateKey: string): string {
  const encoded = encodeURIComponent(key);
  return kind === "gold" ? `/news/gold/${encoded}/${dateKey}` : `/news/currency/${encoded}/${dateKey}`;
}

export function itemReportSegment(kind: ItemReportKind): "gold" | "currency" {
  return kind === "gold" ? "gold" : "currency";
}

export interface ItemReport extends ItemReportMeta {
  report: DailyReportData;
  metric: MetricSummary | null;
  missing: MissingMetric | null;
  currency: CurrencyMetric | null;
  series: ReportChartSeries | null;
  /** Related combined article, used for a cross-link. */
  newsId: number | null;
}

function seriesFor(report: DailyReportData, key: string, unit: ReportChartSeries["unit"]) {
  return (
    report.chart_series?.find(
      (series) => series.key.toLowerCase() === key.toLowerCase() && series.unit === unit
    ) ?? null
  );
}

/** Reads one item's page from the stored report for a Cairo date. */
export async function loadItemReport(
  kind: ItemReportKind,
  key: string,
  dateKey: string
): Promise<ItemReport | null> {
  if (!isValidDateKey(dateKey)) return null;
  const meta = findItemMeta(kind, key);
  if (!meta) return null;

  const report = await getDailyMarketReport(dateKey);
  if (!report) return null;

  const metric =
    kind === "gold"
      ? report.metrics.find((entry) => entry.key.toLowerCase() === meta.key.toLowerCase()) ?? null
      : null;
  const missing =
    kind === "gold"
      ? report.missing_metrics.find((entry) => entry.key.toLowerCase() === meta.key.toLowerCase()) ??
        null
      : null;
  const currency =
    kind === "currency"
      ? (report.currency_metrics ?? []).find(
          (entry) => entry.code.toUpperCase() === meta.key.toUpperCase()
        ) ?? null
      : null;

  if (kind === "currency" && !currency) return null;
  if (kind === "gold" && !metric && !missing) return null;

  await ensureInitialized();
  const db = getDb();
  const article = await db.execute("SELECT id FROM news WHERE external_key = ? LIMIT 1", [
    `daily-report:${dateKey}`,
  ]);
  const articleRow = article.rows[0] as Record<string, unknown> | undefined;

  return {
    ...meta,
    report,
    metric,
    missing,
    currency,
    series: seriesFor(report, meta.key, kind === "currency" ? "currency" : metric?.group === "coin" ? "coin" : "gram"),
    newsId: articleRow ? Number(articleRow.id) : null,
  };
}

/**
 * Newest stored date that actually contains this item. Used for the "latest
 * daily report" link on karat/currency pages; it never guesses a date.
 */
export async function latestItemReportDate(
  kind: ItemReportKind,
  key: string,
  lookback = 90
): Promise<string | null> {
  const meta = findItemMeta(kind, key);
  if (!meta) return null;
  await ensureInitialized();
  const db = getDb();
  const result = await db.execute(
    "SELECT report_date, data_json FROM daily_market_reports ORDER BY report_date DESC LIMIT ?",
    [lookback]
  );

  for (const raw of result.rows) {
    const row = raw as Record<string, unknown>;
    const dateKey = String(row.report_date ?? "");
    if (!isValidDateKey(dateKey)) continue;
    let report: DailyReportData;
    try {
      report = JSON.parse(String(row.data_json)) as DailyReportData;
    } catch {
      continue;
    }
    if (kind === "gold") {
      const found =
        report.metrics?.some((entry) => entry.key.toLowerCase() === meta.key.toLowerCase()) ||
        report.missing_metrics?.some(
          (entry) => entry.key.toLowerCase() === meta.key.toLowerCase()
        );
      if (found) return dateKey;
    } else {
      const found = (report.currency_metrics ?? []).some(
        (entry) => entry.code.toUpperCase() === meta.key.toUpperCase()
      );
      if (found) return dateKey;
    }
  }
  return null;
}

/** All report dates for one item, newest first, for "previous/next" links. */
export async function itemReportDates(
  kind: ItemReportKind,
  key: string,
  lookback = 90
): Promise<string[]> {
  const meta = findItemMeta(kind, key);
  if (!meta) return [];
  await ensureInitialized();
  const db = getDb();
  const result = await db.execute(
    "SELECT report_date, data_json FROM daily_market_reports ORDER BY report_date DESC LIMIT ?",
    [lookback]
  );

  const dates: string[] = [];
  for (const raw of result.rows) {
    const row = raw as Record<string, unknown>;
    const dateKey = String(row.report_date ?? "");
    if (!isValidDateKey(dateKey)) continue;
    try {
      const report = JSON.parse(String(row.data_json)) as DailyReportData;
      const found =
        kind === "gold"
          ? report.metrics?.some((entry) => entry.key.toLowerCase() === meta.key.toLowerCase()) ||
            report.missing_metrics?.some(
              (entry) => entry.key.toLowerCase() === meta.key.toLowerCase()
            )
          : (report.currency_metrics ?? []).some(
              (entry) => entry.code.toUpperCase() === meta.key.toUpperCase()
            );
      if (found) dates.push(dateKey);
    } catch {
      // Ignore a malformed row; a later valid report can still be linked.
    }
  }
  return dates;
}
