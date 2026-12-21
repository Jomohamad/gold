import {
  contentBlockHiddenSql,
  getDb,
  initDb,
  seedDefaultData,
  expireTransientSettings,
} from "@/lib/db";
import { getPricingFreshnessSnapshot } from "@/lib/pricing/read";
import { schedulePriceCollection } from "@/lib/pricing/route-helpers";
import { isPublicSettingKey, PUBLIC_SETTING_KEYS } from "@/lib/settings-keys";
import type { PricesApiResponse } from "@/hooks/use-gold";

let initialized = false;
let initPromise: Promise<void> | null = null;

/**
 * Shares one initialisation across concurrent readers.
 *
 * `/api/prices` is the first endpoint a page load hits and the homepage
 * server render now reads the same payload; without this, N simultaneous
 * readers each run `initDb()` + `seedDefaultData()` and the slowest one
 * defines the latency for all of them. A failed attempt clears the promise so
 * the next reader can retry.
 */
export function ensurePricesInitialized(): Promise<void> {
  if (initialized) return Promise.resolve();
  if (!initPromise) {
    initPromise = (async () => {
      await initDb();
      await seedDefaultData();
      initialized = true;
    })().catch((error) => {
      initPromise = null;
      throw error;
    });
  }
  return initPromise;
}

/**
 * Cap the legacy history series per karat instead of shipping the newest 10,000
 * rows on every read. The homepage chart only needs a bounded series, and the
 * unbounded read made the hot public endpoint progressively slower as history
 * accumulated.
 */
const LEGACY_HISTORY_PER_KARAT = 240;

/**
 * Builds the exact payload `/api/prices` returns.
 *
 * Shared by the API route and the homepage server render so the first paint
 * already contains real prices instead of a client-side skeleton waiting on a
 * fetch round-trip. Both callers must treat the result as a snapshot: it is
 * never cached here, and the client query still refreshes it on its own
 * cadence.
 */
export async function buildPricesPayload(): Promise<PricesApiResponse> {
  await ensurePricesInitialized();

  const db = getDb();

  await expireTransientSettings(db);

  // Collection is centralised and lease-protected. This call only schedules a
  // run when the provider cadence says one is due; visitors never cause one
  // upstream request each.
  schedulePriceCollection("api_prices");

  const nowIso = new Date().toISOString();
  const notBlocked = `AND NOT ${contentBlockHiddenSql("?")}`;

  // Narrow the SELECT itself as well as filtering in JS, so auth rows are
  // never even read into memory on a public endpoint.
  const publicKeys = [...PUBLIC_SETTING_KEYS];
  const publicSettingsSql =
    publicKeys.length > 0
      ? `SELECT key, value FROM settings WHERE key IN (${publicKeys.map(() => "?").join(", ")})`
      : "SELECT key, value FROM settings WHERE 1 = 0";

  const [pricesResult, settingsResult, announcementsResult, sectionsResult, blocksResult, historyResult, freshness] =
    await Promise.all([
      db.execute(
        `SELECT id, karat, name_ar, name_en, buy_price, sell_price, is_active, sort_order, unit, updated_at FROM gold_prices WHERE is_active = 1 ${notBlocked} ORDER BY sort_order ASC`,
        [nowIso, nowIso]
      ),
      db.execute(publicSettingsSql, publicKeys),
      db.execute(
        `SELECT * FROM announcements WHERE is_active = 1 ${notBlocked} AND (start_date IS NULL OR date(start_date) <= date('now')) AND (end_date IS NULL OR date(end_date) >= date('now')) ORDER BY priority DESC, created_at DESC`,
        [nowIso, nowIso]
      ),
      db.execute(
        `SELECT * FROM sections WHERE is_active = 1 ${notBlocked} ORDER BY sort_order ASC`,
        [nowIso, nowIso]
      ),
      db.execute(
        `SELECT * FROM homepage_blocks WHERE is_active = 1 ${notBlocked} ORDER BY sort_order ASC`,
        [nowIso, nowIso]
      ),
      db.execute(
        `SELECT id, karat, buy_price, sell_price, unit, recorded_at
           FROM (
             SELECT id, karat, buy_price, sell_price, unit, recorded_at,
                    ROW_NUMBER() OVER (PARTITION BY karat ORDER BY recorded_at DESC, id DESC) AS rn
               FROM price_history
           )
          WHERE rn <= ?
          ORDER BY recorded_at DESC`,
        [LEGACY_HISTORY_PER_KARAT]
      ),
      getPricingFreshnessSnapshot().catch(() => null),
    ]);

  // This payload is public and unauthenticated. The settings table also holds
  // authentication material (password hashes, session nonces) and internal
  // cache state, so only keys on the public allowlist are ever serialized.
  const settings: Record<string, string> = {};
  settingsResult.rows.forEach((row: Record<string, unknown>) => {
    const key = row.key as string;
    if (isPublicSettingKey(key)) {
      settings[key] = row.value as string;
    }
  });

  let lastUpdate = new Date().toISOString();
  if (pricesResult.rows.length > 0) {
    const maxUpdated = pricesResult.rows.reduce((max: string | null, row: Record<string, unknown>) => {
      const at = row.updated_at as string | null;
      return !at ? max : !max || at > max ? at : max;
    }, null);
    if (maxUpdated) lastUpdate = maxUpdated;
  }

  // Once the first-party snapshot layer has data it owns freshness. The old
  // 60-second heuristic would flag normal provider cadence as stale.
  const pricingFreshness = freshness?.state ?? "legacy";
  const stale = pricesResult.rows.length === 0 ? true : freshness ? freshness.stale : false;

  return {
    // Rows come back from libSQL as loose `Record`s whose runtime shape
    // matches the public DTOs exactly (same as before, when this object was
    // serialized straight into the JSON response).
    prices: pricesResult.rows as unknown as PricesApiResponse["prices"],
    settings,
    announcements: announcementsResult.rows as unknown as PricesApiResponse["announcements"],
    sections: sectionsResult.rows as unknown as PricesApiResponse["sections"],
    blocks: blocksResult.rows as unknown as PricesApiResponse["blocks"],
    priceHistory: historyResult.rows as unknown as PricesApiResponse["priceHistory"],
    lastUpdate,
    stale,
    pricingFreshness,
    freshness: {
      state: pricingFreshness,
      stale,
      checkedAt: freshness?.checkedAt ?? new Date().toISOString(),
      lastObservedAt: freshness?.lastObservedAt ?? null,
      lastSuccessfulCollectionAt: freshness?.lastSuccessfulCollectionAt ?? null,
      lastCollectionAttemptAt: freshness?.lastCollectionAttemptAt ?? null,
      lastPriceUpdatedAt: freshness?.lastPriceUpdatedAt ?? lastUpdate,
      nextCollectionAt: freshness?.nextCollectionAt ?? null,
      collectionRunning: freshness?.collectionRunning ?? false,
      collectionError: freshness?.collectionError ?? null,
      consecutiveFailures: freshness?.consecutiveFailures ?? 0,
    },
  };
}
