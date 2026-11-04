import { ensureInitialized, getDb } from "@/lib/db";
import { egpPerUnit, parseTimestamp } from "@/lib/daily-report-core";
import { readCurrencySnapshots } from "@/lib/daily-report";
import { allItemMeta, findItemMeta, type ItemReportKind } from "@/lib/item-reports";
import { CURRENCIES } from "@/types";
import {
  buildItemReport,
  itemReportsEquivalent,
  ITEM_REPORT_TIMEZONE,
  type ItemReportObservation,
  type PersistentItemReport,
  type PersistentItemKind,
} from "@/lib/persistent-report-core";

/**
 * Storage and sync for persistent per-item reports.
 *
 * `item_reports` is keyed by `(kind, item_key)`, so every supported karat,
 * coin, metal and currency owns exactly one row and one stable URL. The sync is
 * idempotent: it rebuilds the payload from recorded observations, compares it
 * with the stored payload and writes only when the recorded data changed. A
 * failed or empty collection never replaces a previously valid report.
 */

export interface PersistentReportSyncResult {
  ok: boolean;
  /** Number of supported items considered. */
  scanned: number;
  /** Rows written because the recorded data changed. */
  updated: number;
  /** Rows skipped because nothing changed. */
  unchanged: number;
  /** Existing valid reports kept because this run had no usable data. */
  preserved: number;
  /** Items with no observations and no stored report. */
  unavailable: number;
  error?: string;
}

function recordKey(kind: PersistentItemKind, key: string): string {
  return `${kind}:${key}`;
}

function toNumber(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

async function readStoredReports(): Promise<Map<string, PersistentItemReport>> {
  const db = getDb();
  const result = await db.execute(
    "SELECT kind, item_key, data_json FROM item_reports"
  );
  const stored = new Map<string, PersistentItemReport>();
  for (const raw of result.rows) {
    const row = raw as Record<string, unknown>;
    const kind = String(row.kind ?? "");
    const key = String(row.item_key ?? "");
    if ((kind !== "gold" && kind !== "currency") || !key) continue;
    try {
      const parsed = JSON.parse(String(row.data_json ?? "")) as PersistentItemReport;
      if (!parsed || parsed.kind !== kind || parsed.key !== key) continue;
      stored.set(recordKey(kind, key), parsed);
    } catch {
      // A malformed row is ignored; the next successful sync replaces it.
    }
  }
  return stored;
}

async function readGoldHistory(): Promise<Map<string, ItemReportObservation[]>> {
  const db = getDb();
  const result = await db.execute(
    "SELECT karat, sell_price, recorded_at FROM price_history ORDER BY recorded_at ASC, id ASC"
  );
  const byKey = new Map<string, ItemReportObservation[]>();
  for (const raw of result.rows) {
    const row = raw as Record<string, unknown>;
    const key = String(row.karat ?? "");
    const at = String(row.recorded_at ?? "");
    const value = toNumber(row.sell_price);
    const t = parseTimestamp(at);
    if (!key || t === null || !Number.isFinite(value) || value <= 0) continue;
    const list = byKey.get(key);
    const observation: ItemReportObservation = { t, at, value };
    if (list) list.push(observation);
    else byKey.set(key, [observation]);
  }
  return byKey;
}

async function readCurrencyObservations(): Promise<Map<string, ItemReportObservation[]>> {
  const snapshots = await readCurrencySnapshots();
  const byKey = new Map<string, ItemReportObservation[]>();
  for (const currency of CURRENCIES) {
    const observations: ItemReportObservation[] = [];
    for (const snapshot of snapshots) {
      const rate = egpPerUnit(snapshot.rates, currency.code);
      if (rate === null) continue;
      const at = `${snapshot.date}T12:00:00.000Z`;
      const t = Date.parse(at);
      if (!Number.isFinite(t)) continue;
      observations.push({ t, at, value: rate });
    }
    if (observations.length > 0) byKey.set(currency.code, observations);
  }
  return byKey;
}

async function upsertReport(report: PersistentItemReport): Promise<void> {
  const db = getDb();
  await db.execute(
    `INSERT INTO item_reports
       (kind, item_key, data_json, generated_at, source_updated_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, datetime('now'), datetime('now'))
     ON CONFLICT(kind, item_key) DO UPDATE SET
       data_json = excluded.data_json,
       generated_at = excluded.generated_at,
       source_updated_at = excluded.source_updated_at,
       updated_at = datetime('now')`,
    [
      report.kind,
      report.key,
      JSON.stringify(report),
      report.generated_at,
      report.source_updated_at,
    ]
  );
}

/**
 * Rebuild every supported item report and persist only real changes.
 * Call this after a collection run that actually succeeded.
 */
export async function syncPersistentItemReports(options?: {
  now?: Date;
}): Promise<PersistentReportSyncResult> {
  const empty: PersistentReportSyncResult = {
    ok: true,
    scanned: 0,
    updated: 0,
    unchanged: 0,
    preserved: 0,
    unavailable: 0,
  };

  try {
    await ensureInitialized();
    const now = options?.now ?? new Date();
    const existing = await readStoredReports();
    const goldHistory = await readGoldHistory();
    const currencyHistory = await readCurrencyObservations();

    const metas = [...allItemMeta("gold"), ...allItemMeta("currency")];
    const result: PersistentReportSyncResult = { ...empty, scanned: metas.length };

    for (const meta of metas) {
      const observations =
        meta.kind === "gold"
          ? goldHistory.get(meta.key) ?? []
          : currencyHistory.get(meta.key) ?? [];
      const candidate = buildItemReport(meta, observations, now);
      const stored = existing.get(recordKey(meta.kind, meta.key)) ?? null;

      if (candidate.status === "unavailable") {
        // Never overwrite a valid stored report with an empty collection.
        if (stored && stored.status === "complete") result.preserved += 1;
        else result.unavailable += 1;
        continue;
      }

      if (stored && itemReportsEquivalent(stored, candidate)) {
        result.unchanged += 1;
        continue;
      }

      await upsertReport(candidate);
      result.updated += 1;
    }

    return result;
  } catch (error) {
    console.error("[persistent-item-reports] sync failed:", error);
    return {
      ...empty,
      ok: false,
      error: error instanceof Error ? error.message : "Unknown sync error",
    };
  }
}

/** Loads one stored report by its stable key. */
export async function loadPersistentItemReport(
  kind: ItemReportKind,
  key: string
): Promise<PersistentItemReport | null> {
  const meta = findItemMeta(kind, key);
  if (!meta) return null;
  try {
    await ensureInitialized();
    const db = getDb();
    const result = await db.execute(
      "SELECT data_json FROM item_reports WHERE kind = ? AND item_key = ? LIMIT 1",
      [meta.kind, meta.key]
    );
    const row = result.rows[0] as Record<string, unknown> | undefined;
    if (!row) return null;
    const parsed = JSON.parse(String(row.data_json ?? "")) as PersistentItemReport;
    if (!parsed || parsed.kind !== meta.kind || parsed.key !== meta.key) return null;
    return parsed;
  } catch (error) {
    console.error("[persistent-item-reports] load failed:", error);
    return null;
  }
}

/** All stored reports, used by digest/list screens. */
export async function listPersistentItemReports(): Promise<PersistentItemReport[]> {
  try {
    await ensureInitialized();
    const stored = await readStoredReports();
    return Array.from(stored.values());
  } catch (error) {
    console.error("[persistent-item-reports] list failed:", error);
    return [];
  }
}

export { ITEM_REPORT_TIMEZONE };
export type { PersistentItemReport };
