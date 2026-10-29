import { ensureInitialized, getDb } from "@/lib/db";
import { KARATS, COINS } from "@/types";
import {
  buildDailyReportData,
  dateKeyInTimeZone,
  parseTimestamp,
  previousDateKey,
  REPORT_TIMEZONE,
  zonedDayRange,
  type DailyReportData,
  type ExpectedMetric,
  type HistoryInput,
  type MetricSummary,
} from "@/lib/daily-report-core";

/**
 * Automatic daily market summary.
 *
 * The report is derived exclusively from rows already stored in
 * `price_history`. Nothing is estimated: a metric with no sample for the day is
 * listed as missing and the report is marked `partial`, instead of carrying a
 * previous day's number forward and presenting it as today's price.
 */

export const DAILY_REPORT_TIMEZONE = REPORT_TIMEZONE;

function expectedMetrics(): ExpectedMetric[] {
  const karats: ExpectedMetric[] = KARATS.map((karat) => ({
    key: karat.karat,
    name_ar: karat.name_ar,
    name_en: karat.name_en,
    unit: "gram",
    group: "karat",
  }));
  const coins: ExpectedMetric[] = COINS.map((coin) => ({
    key: coin.karat,
    name_ar: coin.name_ar,
    name_en: coin.name_en,
    unit: "coin",
    group: "coin",
  }));
  return [
    ...karats,
    ...coins,
    {
      key: "silver",
      name_ar: "الفضة",
      name_en: "Silver",
      unit: "gram",
      group: "metal",
    },
  ];
}

function toNumber(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function formatNumber(value: number, isArabic: boolean): string {
  return value.toLocaleString(isArabic ? "ar-EG" : "en-US", {
    maximumFractionDigits: 2,
    minimumFractionDigits: Number.isInteger(value) ? 0 : 2,
  });
}

function unitLabel(unit: string, isArabic: boolean): string {
  if (unit === "coin") return isArabic ? "للقطعة" : "per coin";
  return isArabic ? "للجرام" : "per gram";
}

function changeWord(change: number, isArabic: boolean): string {
  if (Math.abs(change) < 0.005) return isArabic ? "دون تغيير" : "unchanged";
  if (change > 0) return isArabic ? "ارتفاع" : "up";
  return isArabic ? "انخفاض" : "down";
}

function formatCairoDateTime(iso: string | null, isArabic: boolean): string {
  if (!iso) return isArabic ? "غير معروف" : "unknown";
  const time = parseTimestamp(iso);
  if (time === null) return isArabic ? "غير معروف" : "unknown";
  return new Intl.DateTimeFormat(isArabic ? "ar-EG" : "en-GB", {
    timeZone: DAILY_REPORT_TIMEZONE,
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(time));
}

function formatCairoDate(iso: string, isArabic: boolean): string {
  const time = parseTimestamp(iso);
  if (time === null) return iso;
  return new Intl.DateTimeFormat(isArabic ? "ar-EG" : "en-GB", {
    timeZone: DAILY_REPORT_TIMEZONE,
    dateStyle: "full",
  }).format(new Date(time));
}

function metricLine(metric: MetricSummary, isArabic: boolean): string {
  const change = `${metric.change >= 0 ? "+" : ""}${formatNumber(
    metric.change,
    isArabic
  )} (${metric.change >= 0 ? "+" : ""}${formatNumber(metric.change_pct, isArabic)}%)`;
  return `- **${isArabic ? metric.name_ar : metric.name_en}**: ${formatNumber(
    metric.last,
    isArabic
  )} ${isArabic ? "ج.م" : "EGP"} ${unitLabel(metric.unit, isArabic)} — ${changeWord(
    metric.change,
    isArabic
  )} ${change}`;
}

export interface GeneratedDailyReport {
  report: DailyReportData;
  reportId: number;
  newsId: number | null;
  articleCreated: boolean;
  alreadyExisted: boolean;
  message: string;
}

async function findNewsId(externalKey: string): Promise<number | null> {
  const db = getDb();
  const result = await db.execute("SELECT id FROM news WHERE external_key = ? LIMIT 1", [
    externalKey,
  ]);
  const row = result.rows[0] as Record<string, unknown> | undefined;
  return row ? Number(row.id) : null;
}

function buildArticle(
  report: DailyReportData
): { title_ar: string; title_en: string; summary_ar: string; summary_en: string; content_ar: string; content_en: string } {
  const dateAr = formatCairoDate(report.range.start, true);
  const dateEn = formatCairoDate(report.range.start, false);
  const hasMetrics = report.metrics.length > 0;

  const linesAr = report.metrics.map((metric) => metricLine(metric, true));
  const linesEn = report.metrics.map((metric) => metricLine(metric, false));

  const missingAr = report.missing_metrics.map((metric) => metric.name_ar);
  const missingEn = report.missing_metrics.map((metric) => metric.name_en);

  const rangeAr = `${formatCairoDateTime(report.first_at, true)} إلى ${formatCairoDateTime(
    report.last_at,
    true
  )}`;
  const rangeEn = `${formatCairoDateTime(report.first_at, false)} to ${formatCairoDateTime(
    report.last_at,
    false
  )}`;

  const summaryAr = hasMetrics
    ? `ملخص آلي لأسعار السوق المسجلة في ${dateAr}. يعتمد التقرير على ${formatNumber(
        report.sample_count,
        true
      )} قراءة فعلية من سجل الأسعار${report.status === "partial" ? "، مع الإشارة إلى البيانات الناقصة" : ""}.`
    : `لم تُسجَّل قراءات أسعار كافية لإعداد ملخص ${dateAr}.`;
  const summaryEn = hasMetrics
    ? `Automated summary of recorded market prices for ${dateEn}. Based on ${formatNumber(
        report.sample_count,
        false
      )} actual price-history samples${report.status === "partial" ? ", with missing data disclosed" : ""}.`
    : `Not enough recorded price samples were available to build a summary for ${dateEn}.`;

  const contentAr: string[] = [
    `## ملخص سوق الذهب — ${dateAr}`,
    "",
    "تعتمد الأرقام التالية على سجل الأسعار الداخلي لمنصة ذهب، وتُعرض بالجنيه المصري. التغيير محسوب من أول قراءة إلى آخر قراءة مسجّلة خلال اليوم.",
    "",
    ...(linesAr.length > 0 ? linesAr : ["- لا توجد قراءات مسجلة لهذا اليوم."]),
    "",
  ];

  if (missingAr.length > 0) {
    contentAr.push(
      `**بيانات ناقصة:** لم تتوفر قراءات لهذا اليوم لـ: ${missingAr.join("، ")}. لا يتم تعويض القيم المفقودة بأرقام تقديرية.`,
      ""
    );
  }

  contentAr.push(
    `**فترة التسجيل:** ${rangeAr} (${DAILY_REPORT_TIMEZONE}).`,
    "",
    "## اقرأ أيضًا",
    "- [المخططات](/charts)",
    "- [المقارنة](/compare)",
    "- [أسعار العملات](/currency)",
    "- [المصنعين](/manufacturers)",
    "- [كل أخبار الذهب](/news)",
    "",
    "المصدر: سجل الأسعار الداخلي لمنصة ذهب. هذا الملخص معلوماتي ولا يُعد نصيحة استثمارية."
  );

  const contentEn: string[] = [
    `## Gold Market Summary — ${dateEn}`,
    "",
    "The figures below come from the platform's internal price history and are shown in Egyptian pounds. Change is measured from the first to the last recorded reading during the day.",
    "",
    ...(linesEn.length > 0 ? linesEn : ["- No readings were recorded for this day."]),
    "",
  ];

  if (missingEn.length > 0) {
    contentEn.push(
      `**Missing data:** no readings were available for: ${missingEn.join(", ")}. Missing values are not replaced with estimates.`,
      ""
    );
  }

  contentEn.push(
    `**Recording window:** ${rangeEn} (${DAILY_REPORT_TIMEZONE}).`,
    "",
    "## Read next",
    "- [Charts](/charts)",
    "- [Compare](/compare)",
    "- [Currency rates](/currency)",
    "- [Manufacturers](/manufacturers)",
    "- [All gold news](/news)",
    "",
    "Source: the platform's internal price history. This summary is informational and is not investment advice."
  );

  return {
    title_ar: `ملخص سوق الذهب في مصر — ${dateAr}`,
    title_en: `Egypt Gold Market Summary — ${dateEn}`,
    summary_ar: summaryAr,
    summary_en: summaryEn,
    content_ar: contentAr.join("\n"),
    content_en: contentEn.join("\n"),
  };
}

/**
 * Build (or rebuild) the report for one Cairo calendar day.
 *
 * Idempotency: `daily_market_reports.report_date` is unique and news articles
 * carry `external_key = daily-report:YYYY-MM-DD`, so repeated cron runs update
 * the same rows instead of creating duplicates. Existing articles are never
 * deleted, including ones an editor has amended: the text is refreshed from the
 * stored price history but the row id stays stable.
 */
export async function generateDailyMarketReport(options?: {
  date?: string;
  now?: Date;
  force?: boolean;
}): Promise<GeneratedDailyReport> {
  await ensureInitialized();
  const db = getDb();
  const now = options?.now ?? new Date();
  const dateKey =
    options?.date ??
    previousDateKey(dateKeyInTimeZone(now.getTime(), DAILY_REPORT_TIMEZONE));

  const expected = expectedMetrics();
  const range = zonedDayRange(dateKey, DAILY_REPORT_TIMEZONE);

  // Read a couple of extra days around the Cairo day so timestamps written in
  // either SQLite's space-separated UTC format or ISO-8601 have no chance of
  // being clipped by a string comparison at the boundary. Exact filtering is
  // done in JavaScript afterwards.
  const wideStart = new Date(range.start - 2 * 86_400_000).toISOString().slice(0, 10);
  const wideEnd = new Date(range.end + 2 * 86_400_000).toISOString().slice(0, 10);

  const result = await db.execute(
    `SELECT karat, buy_price, sell_price, unit, recorded_at
     FROM price_history
     WHERE recorded_at >= ? AND recorded_at < ?
     ORDER BY recorded_at ASC, id ASC`,
    [wideStart, wideEnd]
  );

  const records: HistoryInput[] = [];
  for (const raw of result.rows) {
    const row = raw as Record<string, unknown>;
    const at = String(row.recorded_at ?? "");
    const time = parseTimestamp(at);
    if (time === null || time < range.start || time >= range.end) continue;
    const key = String(row.karat ?? "");
    if (!key) continue;
    records.push({
      key,
      buy: toNumber(row.buy_price),
      sell: toNumber(row.sell_price),
      unit: String(row.unit ?? "gram"),
      at,
    });
  }

  const report = buildDailyReportData({
    dateKey,
    expected,
    records,
    generatedAt: now,
  });

  const existingReport = await db.execute(
    "SELECT id, news_id FROM daily_market_reports WHERE report_date = ? LIMIT 1",
    [dateKey]
  );
  const existingReportRow = existingReport.rows[0] as Record<string, unknown> | undefined;

  const dataJson = JSON.stringify(report);
  if (existingReportRow) {
    await db.execute(
      `UPDATE daily_market_reports
       SET timezone = ?, status = ?, data_json = ?, generated_at = ?, updated_at = datetime('now')
       WHERE report_date = ?`,
      [DAILY_REPORT_TIMEZONE, report.status, dataJson, report.generated_at, dateKey]
    );
  } else {
    await db.execute(
      `INSERT INTO daily_market_reports (report_date, timezone, status, data_json, generated_at, updated_at)
       VALUES (?, ?, ?, ?, ?, datetime('now'))`,
      [dateKey, DAILY_REPORT_TIMEZONE, report.status, dataJson, report.generated_at]
    );
  }

  const storedReport = await db.execute(
    "SELECT id, news_id FROM daily_market_reports WHERE report_date = ? LIMIT 1",
    [dateKey]
  );
  const storedReportRow = storedReport.rows[0] as Record<string, unknown>;
  const reportId = Number(storedReportRow.id);
  let newsId = storedReportRow.news_id ? Number(storedReportRow.news_id) : null;

  if (report.metrics.length === 0) {
    return {
      report,
      reportId,
      newsId,
      articleCreated: false,
      alreadyExisted: Boolean(existingReportRow),
      message: existingReportRow
        ? "No price-history samples were found for this day; the stored report was refreshed without an article."
        : "No price-history samples were found for this day; report stored without an article.",
    };
  }

  const externalKey = `daily-report:${dateKey}`;
  const article = buildArticle(report);
  const existingNewsId = newsId ?? (await findNewsId(externalKey));
  const alreadyExisted = existingNewsId !== null;

  if (existingNewsId) {
    await db.execute(
      `UPDATE news
       SET title_ar = ?, title_en = ?, summary_ar = ?, summary_en = ?,
           content_ar = ?, content_en = ?, is_active = 1, external_key = ?,
           published_at = COALESCE(NULLIF(published_at, ''), ?), updated_at = datetime('now')
       WHERE id = ?`,
      [
        article.title_ar,
        article.title_en,
        article.summary_ar,
        article.summary_en,
        article.content_ar,
        article.content_en,
        externalKey,
        report.generated_at,
        existingNewsId,
      ]
    );
    newsId = existingNewsId;
  } else {
    const inserted = await db.execute(
      `INSERT INTO news
         (title_ar, title_en, summary_ar, summary_en, content_ar, content_en,
          image_url, source_url, is_active, published_at, external_key, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, NULL, NULL, 1, ?, ?, datetime('now'), datetime('now'))`,
      [
        article.title_ar,
        article.title_en,
        article.summary_ar,
        article.summary_en,
        article.content_ar,
        article.content_en,
        report.generated_at,
        externalKey,
      ]
    );
    newsId = Number(inserted.lastInsertRowid);
  }

  await db.execute(
    `UPDATE daily_market_reports
     SET news_id = ?, status = ?, data_json = ?, updated_at = datetime('now')
     WHERE report_date = ?`,
    [newsId, report.status, dataJson, dateKey]
  );

  return {
    report,
    reportId,
    newsId,
    articleCreated: !alreadyExisted,
    alreadyExisted,
    message: alreadyExisted
      ? "Daily report and article refreshed."
      : "Daily report and article created.",
  };
}

export async function getDailyMarketReport(dateKey: string): Promise<DailyReportData | null> {
  await ensureInitialized();
  const db = getDb();
  const result = await db.execute(
    "SELECT data_json FROM daily_market_reports WHERE report_date = ? LIMIT 1",
    [dateKey]
  );
  const row = result.rows[0] as Record<string, unknown> | undefined;
  if (!row) return null;
  try {
    return JSON.parse(String(row.data_json)) as DailyReportData;
  } catch {
    return null;
  }
}
