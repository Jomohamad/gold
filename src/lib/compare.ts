/**
 * Pure comparison engine for the flexible /compare page.
 *
 * Item values are always in their native unit (EGP per gram, per coin, or per
 * currency unit). Cross-unit comparisons are still meaningful in `percent` and
 * `indexed` modes, so the UI can compare a gold karat, a currency and a
 * manufacturer product without pretending their absolute numbers are the same
 * kind of quantity.
 */

export type CompareKind = "gold" | "currency" | "product";
export type CompareMode = "absolute" | "percent" | "indexed";

export interface ComparePoint {
  t: number;
  v: number;
}

export interface CompareItem {
  id: string;
  kind: CompareKind;
  ref: string;
  label_ar: string;
  label_en: string;
  unit_ar: string;
  unit_en: string;
  points: ComparePoint[];
  current?: ComparePoint | null;
  note_ar?: string;
  note_en?: string;
  estimate?: boolean;
}

export interface ComparePeriod {
  key: string;
  ms: number;
  bucketMs: number;
}

export const COMPARE_PERIODS: ComparePeriod[] = [
  { key: "24h", ms: 86_400_000, bucketMs: 2 * 3_600_000 },
  { key: "7d", ms: 7 * 86_400_000, bucketMs: 12 * 3_600_000 },
  { key: "30d", ms: 30 * 86_400_000, bucketMs: 86_400_000 },
  { key: "90d", ms: 90 * 86_400_000, bucketMs: 3 * 86_400_000 },
  { key: "1y", ms: 365 * 86_400_000, bucketMs: 7 * 86_400_000 },
];

export function periodByKey(key: string): ComparePeriod {
  return COMPARE_PERIODS.find((period) => period.key === key) ?? COMPARE_PERIODS[0];
}

export type BaselineKind = "at-or-before" | "first-in-range" | "none";

export interface CompareRow {
  item: CompareItem;
  start: ComparePoint | null;
  end: ComparePoint | null;
  change: number | null;
  changePct: number | null;
  low: number | null;
  high: number | null;
  samples: number;
  baselineKind: BaselineKind;
  /** True when the first sample is later than the requested start. */
  baselinePartial: boolean;
  rangeStart: number;
  rangeEnd: number;
}

function normalize(points: ComparePoint[], current?: ComparePoint | null): ComparePoint[] {
  const all = current ? [...points, current] : points;
  const usable = all
    .filter((point) => Number.isFinite(point.t) && Number.isFinite(point.v) && point.v > 0)
    .sort((a, b) => a.t - b.t);

  const deduped: ComparePoint[] = [];
  for (const point of usable) {
    const previous = deduped[deduped.length - 1];
    if (previous && previous.t === point.t) deduped[deduped.length - 1] = point;
    else deduped.push(point);
  }
  return deduped;
}

/** Last point at or before `time`, using a binary search. */
export function valueAtOrBefore(points: ComparePoint[], time: number): ComparePoint | null {
  let low = 0;
  let high = points.length - 1;
  let found: ComparePoint | null = null;
  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    if (points[mid].t <= time) {
      found = points[mid];
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  return found;
}

function firstAtOrAfter(points: ComparePoint[], time: number): ComparePoint | null {
  for (const point of points) {
    if (point.t >= time) return point;
  }
  return null;
}

function percentChange(start: number, end: number): number {
  return Math.round(((end - start) / start) * 10_000) / 100;
}

export function buildCompareRow(
  item: CompareItem,
  period: ComparePeriod,
  now: number
): CompareRow {
  const rangeEnd = now;
  const rangeStart = now - period.ms;
  const points = normalize(item.points, item.current);

  let start = valueAtOrBefore(points, rangeStart);
  let baselineKind: BaselineKind = "at-or-before";
  if (!start) {
    start = firstAtOrAfter(points, rangeStart);
    baselineKind = start ? "first-in-range" : "none";
  }

  const end = valueAtOrBefore(points, rangeEnd);
  const inRange = points.filter((point) => point.t >= rangeStart && point.t <= rangeEnd);
  const values = inRange.map((point) => point.v);
  if (start && (!inRange.length || inRange[0].t > start.t)) values.unshift(start.v);

  const change = start && end ? Math.round((end.v - start.v) * 100) / 100 : null;
  const changePct = start && end ? percentChange(start.v, end.v) : null;

  return {
    item,
    start,
    end,
    change,
    changePct,
    low: values.length > 0 ? Math.min(...values) : null,
    high: values.length > 0 ? Math.max(...values) : null,
    samples: inRange.length,
    baselineKind,
    baselinePartial: baselineKind === "first-in-range",
    rangeStart,
    rangeEnd,
  };
}

export interface CompareChartPoint {
  t: number;
  values: Record<string, number | null>;
}

function compareValue(value: number, base: number | null, mode: CompareMode): number | null {
  if (mode === "absolute") return Math.round(value * 100) / 100;
  if (base === null || base <= 0) return null;
  if (mode === "percent") return Math.round(((value - base) / base) * 10_000) / 100;
  return Math.round((value / base) * 10_000) / 100;
}

/**
 * Build a forward-filled chart series at fixed bucket boundaries. Forward
 * filling is deliberate: it shows the last known price between recorded samples
 * instead of drawing a misleading line only on sample timestamps.
 */
export function buildCompareChart(
  rows: CompareRow[],
  period: ComparePeriod,
  now: number,
  mode: CompareMode
): CompareChartPoint[] {
  const times: number[] = [now - period.ms];
  for (let t = now - period.ms + period.bucketMs; t < now; t += period.bucketMs) {
    times.push(Math.round(t));
  }
  times.push(now);

  const normalized = rows.map((row) => ({
    id: row.item.id,
    base: row.start?.v ?? null,
    points: normalize(row.item.points, row.item.current),
  }));

  return times.map((time) => {
    const values: Record<string, number | null> = {};
    for (const series of normalized) {
      const point = valueAtOrBefore(series.points, time);
      values[series.id] = point ? compareValue(point.v, series.base, mode) : null;
    }
    return { t: time, values };
  });
}

export interface CompareItemOption {
  value: string;
  kind: CompareKind;
  ref: string;
  label_ar: string;
  label_en: string;
  unit_ar: string;
  unit_en: string;
  group_ar: string;
  group_en: string;
}

/** Stable id used for React keys and chart series. */
export function compareItemId(kind: CompareKind, ref: string | number): string {
  return `${kind}:${ref}`;
}
