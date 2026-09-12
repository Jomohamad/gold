import { notFound } from "next/navigation";
import { contentBlockHiddenSql, getDb, ensureInitialized } from "@/lib/db";
import AdvertisementDetailClient from "./advertisement-detail-client";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

export default async function AdvertisementPage({ params }: Props) {
  const { id } = await params;
  const numId = Number(id);
  if (!Number.isInteger(numId) || numId <= 0) notFound();

  await ensureInitialized();
  const db = getDb();
  const nowIso = new Date().toISOString();
  const notBlocked = `AND NOT ${contentBlockHiddenSql("?")}`;

  const result = await db.execute(
    `SELECT id, title_ar, title_en, content_ar, content_en, image_url, priority,
            start_date, end_date, created_at
     FROM announcements
     WHERE id = ? AND is_active = 1 ${notBlocked}
       AND (start_date IS NULL OR date(start_date) <= date('now'))
       AND (end_date IS NULL OR date(end_date) >= date('now'))`,
    [numId, nowIso, nowIso]
  );

  const row = result.rows[0] as Record<string, unknown> | undefined;

  if (!row) notFound();

  const title_ar = typeof row.title_ar === "string" ? row.title_ar.trim() : "";
  const title_en = typeof row.title_en === "string" ? row.title_en.trim() : "";
  const content_ar = typeof row.content_ar === "string" ? row.content_ar.trim() : "";
  const content_en = typeof row.content_en === "string" ? row.content_en.trim() : "";
  const image_url = typeof row.image_url === "string" && row.image_url ? row.image_url : null;

  // Image-only advertisements do not have a detail page.
  if (!(title_ar || title_en || content_ar || content_en)) notFound();

  return (
    <AdvertisementDetailClient
      ad={{
        id: Number(row.id),
        title_ar,
        title_en,
        content_ar,
        content_en,
        image_url,
      }}
    />
  );
}
