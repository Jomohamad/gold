import { NextResponse } from "next/server";
import { getDb, initDb, seedDefaultData } from "@/lib/db";

let initialized = false;

export async function GET() {
  if (!initialized) {
    await initDb();
    await seedDefaultData();
    initialized = true;
  }

  const db = getDb();

  try {
    const [pricesResult, settingsResult, announcementsResult, sectionsResult, blocksResult, historyResult] =
      await Promise.all([
        db.execute("SELECT karat, name_ar, name_en, buy_price, sell_price, updated_at FROM gold_prices WHERE is_active = 1 ORDER BY sort_order ASC"),
        db.execute("SELECT * FROM settings"),
        db.execute("SELECT * FROM announcements WHERE is_active = 1 ORDER BY priority DESC, created_at DESC"),
        db.execute("SELECT * FROM sections WHERE is_active = 1 ORDER BY sort_order ASC"),
        db.execute("SELECT * FROM homepage_blocks WHERE is_active = 1 ORDER BY sort_order ASC"),
        db.execute("SELECT karat, buy_price, sell_price, recorded_at FROM price_history ORDER BY recorded_at DESC LIMIT 120"),
      ]);

    const settings: Record<string, string> = {};
    settingsResult.rows.forEach((row: Record<string, unknown>) => {
      settings[row.key as string] = row.value as string;
    });

    return NextResponse.json({
      prices: pricesResult.rows,
      settings,
      announcements: announcementsResult.rows,
      sections: sectionsResult.rows,
      blocks: blocksResult.rows,
      priceHistory: historyResult.rows,
      lastUpdate: new Date().toISOString(),
    });
  } catch (error) {
    console.error("prices route error:", error);
    return NextResponse.json({ error: (error as Error).message }, { status: 500 });
  }
}
