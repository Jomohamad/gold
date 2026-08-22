import { NextResponse } from "next/server";
import { getDb, initDb, seedDefaultData, fetchLivePrices } from "@/lib/db";

let initialized = false;

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    console.log("[PRICE DEBUG] Request time:", new Date().toISOString());
    if (!initialized) {
      await initDb();
      await seedDefaultData();
      initialized = true;
    }

    const db = getDb();

    await fetchLivePrices().catch((err) => {
      console.error("[API /prices] fetchLivePrices failed:", (err as Error).message);
    });

    const [pricesResult, settingsResult, announcementsResult, sectionsResult, blocksResult, historyResult] =
      await Promise.all([
        db.execute("SELECT id, karat, name_ar, name_en, buy_price, sell_price, is_active, sort_order, unit, updated_at FROM gold_prices WHERE is_active = 1 ORDER BY sort_order ASC"),
        db.execute("SELECT * FROM settings"),
        db.execute("SELECT * FROM announcements WHERE is_active = 1 ORDER BY priority DESC, created_at DESC"),
        db.execute("SELECT * FROM sections WHERE is_active = 1 ORDER BY sort_order ASC"),
        db.execute("SELECT * FROM homepage_blocks WHERE is_active = 1 ORDER BY sort_order ASC"),
        db.execute("SELECT id, karat, buy_price, sell_price, unit, recorded_at FROM price_history ORDER BY recorded_at DESC LIMIT 10000"),
      ]);

    const settings: Record<string, string> = {};
    settingsResult.rows.forEach((row: Record<string, unknown>) => {
      settings[row.key as string] = row.value as string;
    });

    console.log(
      "[PRICE DEBUG] Website API response:",
      new Date().toISOString(),
      "items:",
      pricesResult.rows.length,
      "first:",
      pricesResult.rows[0]
        ? `${(pricesResult.rows[0] as Record<string, unknown>).karat}=${(pricesResult.rows[0] as Record<string, unknown>).sell_price}`
        : "none"
    );

    return NextResponse.json(
      {
        prices: pricesResult.rows,
        settings,
        announcements: announcementsResult.rows,
        sections: sectionsResult.rows,
        blocks: blocksResult.rows,
        priceHistory: historyResult.rows,
        lastUpdate: new Date().toISOString(),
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
      { error: "Failed to fetch prices", details: (error as Error).message },
      { status: 500 }
    );
  }
}
