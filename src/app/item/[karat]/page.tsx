import type { Metadata } from "next";
import { getDb, ensureInitialized } from "@/lib/db";
import { getServerTranslator } from "@/lib/server-language";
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
  const { lang, t } = await getServerTranslator();
  if (!item) {
    return { title: t("seo.item.notFound") };
  }
  const name =
    (lang === "ar" ? item.name_ar || item.name_en : item.name_en || item.name_ar) ||
    item.karat;
  const locale = lang === "ar" ? "ar-EG" : "en-US";
  const description = t("seo.item.description")
    .replace("{name}", name)
    .replace("{sell}", item.sell_price.toLocaleString(locale))
    .replace("{buy}", item.buy_price.toLocaleString(locale));
  return {
    title: `${t("seo.item.titlePrefix")} ${name} ${t("seo.item.titleSuffix")}`,
    description,
    openGraph: {
      title: `${t("seo.item.titlePrefix")} ${name} ${t("seo.item.titleSuffix")}`,
      description,
      locale: lang === "ar" ? "ar_EG" : "en_US",
    },
  };
}

export default async function ItemDetailPage({ params }: Props) {
  const { karat: slug } = await params;
  const key = decodeURIComponent(slug);
  const initialItem = await getItem(slug);
  return <ItemDetailClient slug={key} initialItem={initialItem} />;
}
