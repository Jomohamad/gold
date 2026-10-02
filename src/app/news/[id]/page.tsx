import { notFound } from "next/navigation";
import { getDb, ensureInitialized } from "@/lib/db";
import { requirePageEnabled } from "@/lib/page-guard";
import NewsArticleClient from "./news-article-client";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

export default async function NewsArticlePage({ params }: Props) {
  await requirePageEnabled("news");
  const { id } = await params;
  const numId = Number(id);
  if (!Number.isInteger(numId) || numId <= 0) notFound();

  await ensureInitialized();
  const db = getDb();

  const result = await db.execute(
    `SELECT id, title_ar, title_en, summary_ar, summary_en, content_ar, content_en,
            image_url, source_url, is_active, published_at, created_at
     FROM news
     WHERE id = ? AND is_active = 1
       AND (published_at IS NULL OR datetime(published_at) <= datetime('now'))`,
    [numId]
  );

  const row = result.rows[0] as Record<string, unknown> | undefined;

  if (!row) notFound();

  return (
    <NewsArticleClient
      article={{
        id: Number(row.id),
        title_ar: String(row.title_ar ?? ""),
        title_en: String(row.title_en ?? ""),
        summary_ar: String(row.summary_ar ?? ""),
        summary_en: String(row.summary_en ?? ""),
        content_ar: String(row.content_ar ?? ""),
        content_en: String(row.content_en ?? ""),
        image_url: typeof row.image_url === "string" && row.image_url ? row.image_url : null,
        source_url: typeof row.source_url === "string" && row.source_url ? row.source_url : null,
        published_at: String(row.published_at ?? ""),
      }}
    />
  );
}