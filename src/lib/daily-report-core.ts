/**
 * Pure helpers for the automatic daily market report.
 *
 * Everything in this file is intentionally free of database and framework
 * imports so the date-window and aggregation logic can be unit-tested without a
 * running Next.js server or a libSQL connection.
 */

export const REPORT_TIMEZONE = "Africa/Cairo";

export type ReportStatus = "complete" | "partial";

export interface ExpectedMetric {
  key: string;
  name_ar: string;
  name_en: string;
  unit: string;
  group: "karat" | "coin" | "metal";
}

export interface HistoryInput {
  key: string;
  buy: number;
  sell: number;
  unit: string;
  at: string;
}

export interface MetricSummary {
  key: string;
  name_ar: string;
  name_en: string;
  unit: string;
  group: ExpectedMetric["group"];
  first: number;
  last: number;
  low: number;
  high: number;
  change: number;
  change_pct: number;
  samples: number;
  first_at: string;
  last_at: string;
}

export interface MissingMetric {
  key: string;
  name_ar: string;
  name_en: string;
}

export interface DailyReportData {
  report_date: string;
  timezone: string;
  status: ReportStatus;
  source: "price_history";
  generated_at: string;
  range: { start: string; end: string };
  metrics: MetricSummary[];
  missing_metrics: MissingMetric[];
  sample_count: number;
  first_at: string | null;
  last_at: string | null;
}

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const SQLITE_TS_RE =
  /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,9}))?)?$/;

/**
 * Parse the timestamp formats this project has written over time. SQLite's
 * `datetime('now')` produces "YYYY-MM-DD HH:MM:SS" in UTC without a suffix, so
 * treating it with `new Date(value)` would interpret it as local time on some
 * runtimes. Timestamps without an explicit offset are parsed as UTC.
 */
export function parseTimestamp(value: string | number | Date): number | null {
  if (value instanceof Date) {
    const time = value.getTime();
    return Number.isFinite(time) ? time : null;
  }
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }
  const raw = value.trim();
  if (!raw) return null;

  const sqliteMatch = raw.match(SQLITE_TS_RE);
  if (sqliteMatch) {
    const [, y, mo, d, h, mi, s = "0", fraction = "0"] = sqliteMatch;
    const ms = Number(`0.${fraction}`) * 1000;
    return Date.UTC(
      Number(y),
      Number(mo) - 1,
      Number(d),
      Number(h),
      Number(mi),
      Number(s),
      Math.round(ms)
    );
  }

  if (ISO_DATE_RE.test(raw)) {
    return Date.parse(`${raw}T00:00:00.000Z`);
  }

  const parsed = Date.parse(raw);
  return Number.isFinite(parsed) ? parsed : null;
}

interface LocalParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

const formatterCache = new Map<string, Intl.DateTimeFormat>();

function partsFormatter(timeZone: string): Intl.DateTimeFormat {
  const cached = formatterCache.get(timeZone);
  if (cached) return cached;
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  formatterCache.set(timeZone, formatter);
  return formatter;
}

function localParts(ms: number, timeZone: string): LocalParts {
  const parts = partsFormatter(timeZone).formatToParts(new Date(ms));
  const get = (type: Intl.DateTimeFormatPartTypes): number => {
    const value = parts.find((part) => part.type === type)?.value ?? "0";
    return Number(value);
  };
  return {
    year: get("year"),
    month: get("month"),
    day: get("day"),
    hour: get("hour"),
    minute: get("minute"),
    second: get("second"),
  };
}

/** UTC offset of a time zone at an instant, in milliseconds. */
export function timeZoneOffsetMs(ms: number, timeZone = REPORT_TIMEZONE): number {
  const parts = localParts(ms, timeZone);
  const asUtc = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second
  );
  return asUtc - Math.floor(ms / 1000) * 1000;
}

/** Calendar date (YYYY-MM-DD) of an instant in the supplied time zone. */
export function dateKeyInTimeZone(ms: number, timeZone = REPORT_TIMEZONE): string {
  const parts = localParts(ms, timeZone);
  return `${parts.year.toString().padStart(4, "0")}-${parts.month
    .toString()
    .padStart(2, "0")}-${parts.day.toString().padStart(2, "0")}`;
}

export function previousDateKey(dateKey: string): string {
  const match = dateKey.match(ISO_DATE_RE);
  if (!match) throw new Error(`Invalid date: ${dateKey}`);
  const date = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]) - 1)
  );
  return date.toISOString().slice(0, 10);
}

export function isValidDateKey(value: string): boolean {
  if (!ISO_DATE_RE.test(value)) return false;
  const [, y, m, d] = value.match(ISO_DATE_RE) ?? [];
  const asDate = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d)));
  return asDate.toISOString().slice(0, 10) === value;
}

/**
 * UTC instants bounding a local calendar day in `timeZone`.
 *
 * The offset is evaluated twice because the first guess can land on the other
 * side of a daylight-saving transition. Egypt currently changes clocks at
 * midnight; the second pass picks the correct offset for the resulting instant.
 */
export function zonedDayRange(
  dateKey: string,
  timeZone = REPORT_TIMEZONE
): { start: number; end: number } {
  const match = dateKey.match(ISO_DATE_RE);
  if (!match) throw new Error(`Invalid date: ${dateKey}`);
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  const startTarget = Date.UTC(year, month - 1, day);
  let start = startTarget - timeZoneOffsetMs(startTarget, timeZone);
  start = startTarget - timeZoneOffsetMs(start, timeZone);

  const endTarget = Date.UTC(year, month - 1, day + 1);
  let end = endTarget - timeZoneOffsetMs(endTarget, timeZone);
  end = endTarget - timeZoneOffsetMs(end, timeZone);

  return { start, end };
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Aggregate one metric's records into a first/last/low/high summary. */
export function summarizeMetric(
  expected: ExpectedMetric,
  records: HistoryInput[]
): MetricSummary | null {
  const usable = records
    .map((record) => ({
      ...record,
      time: parseTimestamp(record.at),
    }))
    .filter(
      (record): record is HistoryInput & { time: number } =>
        record.time !== null && Number.isFinite(record.sell) && record.sell > 0
    )
    .sort((a, b) => a.time - b.time || a.at.localeCompare(b.at));

  if (usable.length === 0) return null;

  const sellValues = usable.map((record) => record.sell);
  const first = usable[0].sell;
  const last = usable[usable.length - 1].sell;
  const change = round2(last - first);
  const changePct = first > 0 ? round2((change / first) * 100) : 0;

  return {
    key: expected.key,
    name_ar: expected.name_ar,
    name_en: expected.name_en,
    unit: expected.unit,
    group: expected.group,
    first: round2(first),
    last: round2(last),
    low: round2(Math.min(...sellValues)),
    high: round2(Math.max(...sellValues)),
    change,
    change_pct: changePct,
    samples: usable.length,
    first_at: usable[0].at,
    last_at: usable[usable.length - 1].at,
  };
}

/**
 * Build the complete report payload. A day is `complete` only when every
 * expected metric has at least one recorded sample; anything less is explicitly
 * `partial` and the missing keys are included for the UI and article text.
 */
export function buildDailyReportData(input: {
  dateKey: string;
  timeZone?: string;
  expected: ExpectedMetric[];
  records: HistoryInput[];
  generatedAt?: Date;
}): DailyReportData {
  const timeZone = input.timeZone ?? REPORT_TIMEZONE;
  const range = zonedDayRange(input.dateKey, timeZone);

  const byKey = new Map<string, HistoryInput[]>();
  for (const record of input.records) {
    const list = byKey.get(record.key);
    if (list) list.push(record);
    else byKey.set(record.key, [record]);
  }

  const metrics: MetricSummary[] = [];
  const missing: MissingMetric[] = [];
  for (const expected of input.expected) {
    const summary = summarizeMetric(expected, byKey.get(expected.key) ?? []);
    if (summary) metrics.push(summary);
    else {
      missing.push({
        key: expected.key,
        name_ar: expected.name_ar,
        name_en: expected.name_en,
      });
    }
  }

  const allTimes = metrics
    .flatMap((metric) => [parseTimestamp(metric.first_at), parseTimestamp(metric.last_at)])
    .filter((time): time is number => time !== null);

  return {
    report_date: input.dateKey,
    timezone: timeZone,
    status: missing.length === 0 ? "complete" : "partial",
    source: "price_history",
    generated_at: (input.generatedAt ?? new Date()).toISOString(),
    range: {
      start: new Date(range.start).toISOString(),
      end: new Date(range.end).toISOString(),
    },
    metrics,
    missing_metrics: missing,
    sample_count: metrics.reduce((total, metric) => total + metric.samples, 0),
    first_at:
      allTimes.length > 0 ? new Date(Math.min(...allTimes)).toISOString() : null,
    last_at:
      allTimes.length > 0 ? new Date(Math.max(...allTimes)).toISOString() : null,
  };
}
