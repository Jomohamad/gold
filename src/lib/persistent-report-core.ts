/**
 * Pure model for persistent per-item reports.
 *
 * A report is built from recorded observations only. Nothing is estimated: an
 * item with no valid observation is stored/rendered as `unavailable`, and a
 * report is updated in place when new observations arrive instead of creating a
 * new URL or a new row per day.
 *
 * This file has no framework, database or path-alias imports so the model can be
 * unit-tested with plain Node.
 */

export const ITEM_REPORT_TIMEZONE = "Africa/Cairo";
export const ITEM_REPORT_VERSION = 1 as const;
export const ITEM_REPORT_MAX_POINTS = 120;

export type PersistentItemKind = "gold" | "currency";
export type ItemReportStatus = "complete" | "unavailable";
export type ItemReportDirection = "up" | "down" | "unchanged";

export interface ItemReportMetaLike {
  kind: PersistentItemKind;
  /** Stable key (`21K`, `pound`, `USD`). */
  key: string;
  name_ar: string;
  name_en: string;
  unit_ar: string;
  unit_en: string;
  /** Canonical public page for the underlying item. */
  href: string;
}

/** One real recorded value. `t` is the UTC millisecond timestamp. */
export interface ItemReportObservation {
  t: number;
  at: string;
  value: number;
}

export interface ItemReportPoint {
  t: number;
  v: number;
}

export interface ItemReportChange {
  absolute: number | null;
  percent: number | null;
  direction: ItemReportDirection | null;
}

export interface ItemReportRange {
  low: number;
  high: number;
  samples: number;
  first_at: string;
  last_at: string;
}

export interface PersistentItemReport extends ItemReportMetaLike {
  version: typeof ITEM_REPORT_VERSION;
  status: ItemReportStatus;
  current_value: number | null;
  current_at: string | null;
  previous_value: number | null;
  previous_at: string | null;
  change: ItemReportChange;
  range: ItemReportRange | null;
  series: { points: ItemReportPoint[] } | null;
  /** When this stored report payload was (re)built. */
  generated_at: string;
  /** Newest observation actually used by this report. */
  source_updated_at: string | null;
}

function roundTo(value: number, digits: number): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function directionFor(change: number): ItemReportDirection {
  if (change > 1e-9) return "up";
  if (change < -1e-9) return "down";
  return "unchanged";
}

/** Evenly thin a real series without inventing new values. */
function samplePoints(points: ItemReportPoint[], maxPoints = ITEM_REPORT_MAX_POINTS): ItemReportPoint[] {
  const usable = points
    .filter((point) => Number.isFinite(point.t) && Number.isFinite(point.v) && point.v > 0)
    .sort((a, b) => a.t - b.t);

  const deduped: ItemReportPoint[] = [];
  for (const point of usable) {
    const previous = deduped[deduped.length - 1];
    if (previous && previous.t === point.t) deduped[deduped.length - 1] = point;
    else deduped.push(point);
  }

  if (deduped.length <= maxPoints || maxPoints < 2) return deduped;

  const step = (deduped.length - 1) / (maxPoints - 1);
  const sampled: ItemReportPoint[] = [];
  for (let index = 0; index < maxPoints; index += 1) {
    const point = deduped[Math.round(index * step)];
    if (sampled[sampled.length - 1]?.t !== point.t) sampled.push(point);
  }
  return sampled;
}

/**
 * Build one report from the complete ordered observation list for an item.
 * The current value is the latest observation; the previous value is the one
 * immediately before it, so `change` is a real recorded movement.
 */
export function buildItemReport(
  meta: ItemReportMetaLike,
  observations: ItemReportObservation[],
  generatedAt: Date = new Date()
): PersistentItemReport {
  const usable = observations
    .filter(
      (observation) =>
        Number.isFinite(observation.t) &&
        Number.isFinite(observation.value) &&
        observation.value > 0 &&
        Boolean(observation.at)
    )
    .sort((a, b) => a.t - b.t || a.at.localeCompare(b.at));

  if (usable.length === 0) {
    return {
      version: ITEM_REPORT_VERSION,
      ...meta,
      status: "unavailable",
      current_value: null,
      current_at: null,
      previous_value: null,
      previous_at: null,
      change: { absolute: null, percent: null, direction: null },
      range: null,
      series: null,
      generated_at: generatedAt.toISOString(),
      source_updated_at: null,
    };
  }

  const current = usable[usable.length - 1];
  const previous = usable.length > 1 ? usable[usable.length - 2] : null;
  const currentValue = roundTo(current.value, 4);
  const previousValue = previous ? roundTo(previous.value, 4) : null;
  const absolute = previous ? roundTo(currentValue - previousValue!, 4) : null;
  const percent =
    previous && previousValue !== null && previousValue !== 0
      ? roundTo(((currentValue - previousValue) / previousValue) * 100, 2)
      : null;
  const values = usable.map((observation) => observation.value);

  const points = samplePoints(
    usable.map((observation) => ({ t: observation.t, v: roundTo(observation.value, 4) }))
  );

  return {
    version: ITEM_REPORT_VERSION,
    ...meta,
    status: "complete",
    current_value: currentValue,
    current_at: current.at,
    previous_value: previousValue,
    previous_at: previous?.at ?? null,
    change: {
      absolute,
      percent,
      direction: absolute === null ? null : directionFor(absolute),
    },
    range: {
      low: roundTo(Math.min(...values), 4),
      high: roundTo(Math.max(...values), 4),
      samples: usable.length,
      first_at: usable[0].at,
      last_at: current.at,
    },
    series: points.length > 0 ? { points } : null,
    generated_at: generatedAt.toISOString(),
    source_updated_at: current.at,
  };
}

/** Honest placeholder used when an item has never been synced or has no data. */
export function emptyItemReport(
  meta: ItemReportMetaLike,
  generatedAt: string = ""
): PersistentItemReport {
  return {
    version: ITEM_REPORT_VERSION,
    ...meta,
    status: "unavailable",
    current_value: null,
    current_at: null,
    previous_value: null,
    previous_at: null,
    change: { absolute: null, percent: null, direction: null },
    range: null,
    series: null,
    generated_at: generatedAt,
    source_updated_at: null,
  };
}

/** Deterministic serialisation used to decide whether a write is needed. */
function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record).sort();
  return `{${keys.map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`).join(",")}}`;
}

/**
 * Two reports are equivalent when every stored field matches. `generated_at`
 * changes on every sync, so it is excluded; the comparison asks only "did the
 * recorded data change?".
 */
export function itemReportsEquivalent(
  a: PersistentItemReport | null | undefined,
  b: PersistentItemReport | null | undefined
): boolean {
  if (!a || !b) return false;
  const strip = (report: PersistentItemReport) => {
    const { generated_at: _generated, ...rest } = report;
    return rest;
  };
  return stableStringify(strip(a)) === stableStringify(strip(b));
}

export type ItemReportFreshness = "live" | "recent" | "stale" | "unavailable" | "unknown";

/** Freshness of the newest observation, in the Africa/Cairo presentation. */
export function itemReportFreshness(
  sourceUpdatedAt: string | null,
  nowMs: number
): ItemReportFreshness {
  if (!sourceUpdatedAt) return "unavailable";
  // The shared clock reports 0 before hydration. Without a real "now" the
  // honest answer is "unknown", not "live".
  if (!Number.isFinite(nowMs) || nowMs <= 0) return "unknown";
  const time = Date.parse(sourceUpdatedAt);
  if (!Number.isFinite(time)) return "unknown";
  const age = nowMs - time;
  if (age < 0) return "live";
  if (age <= 30 * 60 * 1000) return "live";
  if (age <= 24 * 60 * 60 * 1000) return "recent";
  return "stale";
}

/** Stable public URL for an item report. Never changes when data updates. */
export function persistentItemReportPath(
  kind: PersistentItemKind,
  key: string
): string {
  return kind === "gold"
    ? `/news/gold/${encodeURIComponent(key)}`
    : `/news/currency/${encodeURIComponent(key)}`;
}
