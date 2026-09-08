import { NextResponse } from "next/server";
import { getDb, initDb, seedDefaultData } from "@/lib/db";

let initialized = false;

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    if (!initialized) {
      await initDb();
      await seedDefaultData();
      initialized = true;
    }

    const db = getDb();
    const result = await db.execute(
      `SELECT id, title_ar, title_en, summary_ar, summary_en, image_url, source_url, is_active, published_at, created_at
       FROM news
       WHERE is_active = 1
       AND (published_at IS NULL OR datetime(published_at) <= datetime('now'))
       ORDER BY published_at DESC, id DESC`
    );
    return NextResponse.json({ news: result.rows });
  } catch (error) {
    console.error("news GET error:", error);
    return NextResponse.json({ error: (error as Error).message }, { status: 500 });
  }
}