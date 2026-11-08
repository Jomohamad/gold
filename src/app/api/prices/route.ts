import { NextResponse } from "next/server";
import { contentBlockHiddenSql, getDb, initDb, seedDefaultData, expireTransientSettings } from "@/lib/db";
import { getPricingFreshnessSnapshot } from "@/lib/pricing/read";
import { schedulePriceCollection } from "@/lib/pricing/route-helpers";
import { isPublicSettingKey, PUBLIC_SETTING_KEYS } from "@/lib/settings-keys";

let initialized = false;

export const dynamic = "force-dynamic";

/**
 * Cap the legacy history series per karat instead of shipping the newest 10,000
 * rows on every poll. The homepage chart only needs a bounded series, and the
 * unbounded read made the hot public endpoint progressively slower as history
 * accumulated.
 */
const LEGACY_HISTORY_PER_KARAT = 240;

export async function GET() {
  try {
    if (!initialized) {
      await initDb();
      await seedDefaultData();
      initialized = true;
    }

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

    // This endpoint is public and unauthenticated. The settings table also holds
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

    // The response is never cached: a visitor must always receive the latest
    // valid stored price and the real collection/observation timestamps.
    return NextResponse.json(
      {
        prices: pricesResult.rows,
        settings,
        announcements: announcementsResult.rows,
        sections: sectionsResult.rows,
        blocks: blocksResult.rows,
        priceHistory: historyResult.rows,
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
      },
      {
        headers: {
          "Cache-Control": "no-store, max-age=0, s-maxage=0, must-revalidate",
        },
      }
    );
  } catch (error) {
    console.error("[API /prices] Error:", {
      message: (error as Error).message,
      stack: (error as Error).stack,
      url: "/api/prices",
      timestamp: new Date().toISOString(),
    });
    return NextResponse.json(
      { error: "Failed to fetch prices" },
      { status: 500 }
    );
  }
}
