import { NextRequest, NextResponse } from "next/server";
import { getDb, initDb, seedDefaultData } from "@/lib/db";
import { excerptFromContent } from "@/lib/news-content";
import { requirePageDataEnabled } from "@/lib/page-guard";

let initialized = false;

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const denied = await requirePageDataEnabled(request, "news");
  if (denied) return denied;

  try {
    if (!initialized) {
      await initDb();
      await seedDefaultData();
      initialized = true;
    }

    const db = getDb();
    const result = await db.execute(
      `SELECT id, title_ar, title_en, summary_ar, summary_en, content_ar, content_en,
              image_url, source_url, is_active, published_at, created_at
       FROM news
       WHERE is_active = 1
       AND (published_at IS NULL OR datetime(published_at) <= datetime('now'))
       ORDER BY published_at DESC, id DESC`
    );
    const news = result.rows.map((row) => {
      const r = row as Record<string, unknown>;
      const { content_ar, content_en, ...rest } = r;
      return {
        ...rest,
        excerpt_ar: excerptFromContent(String(content_ar ?? "")),
        excerpt_en: excerptFromContent(String(content_en ?? "")),
      };
    });
    return NextResponse.json({ news });
  } catch (error) {
    console.error("news GET error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}