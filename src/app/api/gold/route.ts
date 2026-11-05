import { NextResponse } from "next/server";
import { contentBlockHiddenSql, getDb, initDb, seedDefaultData } from "@/lib/db";
import { getPricingFreshnessIndicator } from "@/lib/pricing/read";
import { schedulePriceCollection } from "@/lib/pricing/route-helpers";
import { getCache, setCache } from "@/lib/cache";

export const dynamic = "force-dynamic";

const CACHE_KEY = "gold-prices";

let initialized = false;

async function readPrices() {
  const db = getDb();
  const nowIso = new Date().toISOString();
  const result = await db.execute(
    `SELECT id, karat, name_ar, name_en, buy_price, sell_price, is_active, sort_order, unit, updated_at FROM gold_prices WHERE is_active = 1 AND NOT ${contentBlockHiddenSql("?")} ORDER BY sort_order ASC`,
    [nowIso, nowIso]
  );

  let lastUpdate: string | null = null;
  for (const row of result.rows) {
    const at = row.updated_at as string | null;
    if (at && (!lastUpdate || at > lastUpdate)) lastUpdate = at;
  }

  return {
    prices: result.rows,
    lastUpdate: lastUpdate ?? new Date().toISOString(),
  };
}

export async function GET() {
  try {
    if (!initialized) {
      await initDb();
      await seedDefaultData();
      initialized = true;
    }

    // A visitor never triggers an upstream request directly. The collector is
    // scheduled after the response and only runs when its cadence/lease allow.
    schedulePriceCollection("api_gold");

    const cached = getCache(CACHE_KEY);
    if (cached) {
      return NextResponse.json(cached, {
        headers: {
          "X-Cache": "HIT",
          "Cache-Control": "no-store, max-age=0, s-maxage=0, must-revalidate",
        },
      });
    }

    const response = await readPrices();
    setCache(CACHE_KEY, response, 10);
    return NextResponse.json(response, {
      headers: {
        "X-Cache": "MISS",
        "Cache-Control": "no-store, max-age=0, s-maxage=0, must-revalidate",
      },
    });
  } catch (error) {
    console.error("[API /gold] Error:", {
      message: (error as Error).message,
      stack: (error as Error).stack,
      url: "/api/gold",
      timestamp: new Date().toISOString(),
    });
    try {
      const fallback = await readPrices();
      const pricingFresh = await getPricingFreshnessIndicator().catch(() => null);
      const response = {
        ...fallback,
        stale: pricingFresh === null ? true : !pricingFresh,
        error: "Service temporarily unavailable",
      };
      setCache(CACHE_KEY, response, 10);
      return NextResponse.json(response, {
        headers: {
          "Cache-Control": "no-store, max-age=0, s-maxage=0, must-revalidate",
        },
      });
    } catch {
      return NextResponse.json({ error: "Service unavailable" }, { status: 503 });
    }
  }
}
