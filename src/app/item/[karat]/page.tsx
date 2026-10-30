import type { Metadata } from "next";
import { getDb, ensureInitialized } from "@/lib/db";
import { latestItemReportDate } from "@/lib/item-reports";
import type { GoldPrice } from "@/types";
import ItemDetailClient from "./item-detail-client";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ karat: string }> };

async function getItem(slug: string): Promise<GoldPrice | null> {
  try {
    await ensureInitialized();
    const db = getDb();
    const result = await db.execute(
      "SELECT id, karat, name_ar, name_en, buy_price, sell_price, is_active, sort_order, unit, updated_at, created_at FROM gold_prices WHERE karat = ? LIMIT 1",
      [decodeURIComponent(slug)]
    );
    const row = result.rows[0] as Record<string, unknown> | undefined;
    if (!row) return null;
    return {
      id: Number(row.id),
      karat: String(row.karat),
      name_ar: String(row.name_ar ?? ""),
      name_en: String(row.name_en ?? ""),
      buy_price: Number(row.buy_price),
      sell_price: Number(row.sell_price),
      is_active: Number(row.is_active ?? 1),
      sort_order: Number(row.sort_order ?? 0),
      unit: String(row.unit ?? "gram"),
      updated_at: String(row.updated_at ?? ""),
      created_at: String(row.created_at ?? ""),
    };
  } catch (error) {
    console.error("[item/getItem] Error:", (error as Error).message);
    return null;
  }
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { karat: slug } = await params;
  const item = await getItem(slug);
  if (!item) {
    return { title: "العنصر غير موجود" };
  }
  const name = item.name_ar || item.name_en || item.karat;
  return {
    title: `سعر ${name} اليوم`,
    description: `سعر شراء وبيع ${name} الحالي: ${item.sell_price.toLocaleString("ar-EG")} ج.م للبيع و${item.buy_price.toLocaleString("ar-EG")} ج.م للشراء، مع تاريخ السعر المسجل وتنبيهات الأسعار.`,
  };
}

export default async function ItemDetailPage({ params }: Props) {
  const { karat: slug } = await params;
  const key = decodeURIComponent(slug);
  const initialItem = await getItem(slug);
  // Newest stored day that actually contains this item; null when no report
  // exists yet, in which case no link is rendered.
  const latestReportDate = await latestItemReportDate("gold", key);
  return (
    <ItemDetailClient
      slug={key}
      initialItem={initialItem}
      latestReportDate={latestReportDate}
    />
  );
}
