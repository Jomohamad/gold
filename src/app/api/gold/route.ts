import { NextResponse } from "next/server";
import { contentBlockHiddenSql, getDb, initDb, seedDefaultData } from "@/lib/db";
import { fetchAndSyncPrices } from "@/lib/price-sync";
import { getCache, setCache } from "@/lib/cache";

export const dynamic = "force-dynamic";

const CACHE_KEY = "gold-prices";

let initialized = false;

export async function GET() {
  try {
    if (!initialized) {
      await initDb();
      await seedDefaultData();
      initialized = true;
    }

    const cached = getCache(CACHE_KEY);
    if (cached) {
      return NextResponse.json(cached, {
        headers: {
          "X-Cache": "HIT",
          "Cache-Control": "no-store, max-age=0, s-maxage=0, must-revalidate",
        },
      });
    }

    await fetchAndSyncPrices();
    const db = getDb();
    const nowIso = new Date().toISOString();
    const result = await db.execute(
      `SELECT id, karat, name_ar, name_en, buy_price, sell_price, is_active, sort_order, unit, updated_at FROM gold_prices WHERE is_active = 1 AND NOT ${contentBlockHiddenSql("?")} ORDER BY sort_order ASC`,
      [nowIso, nowIso]
    );

    const response = {
      prices: result.rows,
      lastUpdate: new Date().toISOString(),
    };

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
      const db = getDb();
      const nowIso = new Date().toISOString();
      const result = await db.execute(
        `SELECT id, karat, name_ar, name_en, buy_price, sell_price, is_active, sort_order, unit, updated_at FROM gold_prices WHERE is_active = 1 AND NOT ${contentBlockHiddenSql("?")} ORDER BY sort_order ASC`,
        [nowIso, nowIso]
      );
      const fallback = {
        prices: result.rows,
        lastUpdate: new Date().toISOString(),
        error: "Service temporarily unavailable",
      };
      setCache(CACHE_KEY, fallback, 10);
      return NextResponse.json(fallback, {
        headers: {
          "Cache-Control": "no-store, max-age=0, s-maxage=0, must-revalidate",
        },
      });
    } catch {
      return NextResponse.json({ error: "Service unavailable" }, { status: 503 });
    }
  }
}
