import { NextRequest, NextResponse } from "next/server";
import { ensureInitialized, getDb } from "@/lib/db";
import { excerptFromContent } from "@/lib/news-content";
import { CURRENCIES } from "@/types";

export const dynamic = "force-dynamic";

type SearchItem = {
  id: string;
  label_ar: string;
  label_en: string;
  subtitle_ar?: string;
  subtitle_en?: string;
  href: string;
  meta?: string;
};

type SearchGroup = {
  type: "gold" | "coins" | "currencies" | "products" | "news" | "comparisons";
  label_ar: string;
  label_en: string;
  items: SearchItem[];
};

const GROUP_LABELS: Record<SearchGroup["type"], { ar: string; en: string }> = {
  gold: { ar: "الذهب", en: "Gold" },
  coins: { ar: "الجنيهات والسبائك", en: "Coins & bullion" },
  currencies: { ar: "العملات", en: "Currencies" },
  products: { ar: "منتجات المصنّعين", en: "Manufacturer products" },
  news: { ar: "الأخبار", en: "News" },
  comparisons: { ar: "المقارنات", en: "Comparisons" },
};

const MAX_PER_GROUP = 5;

function matches(haystack: Array<unknown>, query: string): boolean {
  return haystack.some((value) =>
    String(value ?? "")
      .toLowerCase()
      .includes(query)
  );
}

/**
 * Server-backed site search.
 *
 * Results come from the same rows the public pages render: active gold prices,
 * published manufacturer products, published news, the supported-currency list
 * and static comparison pages. Nothing is invented and no external service is
 * called on a keystroke.
 */
export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const raw = (url.searchParams.get("q") ?? "").trim().slice(0, 80);
  const query = raw.toLowerCase();
  if (query.length < 2) {
    return NextResponse.json({ query: raw, groups: [], total: 0 });
  }

  try {
    await ensureInitialized();
    const db = getDb();
    const [priceRows, productRows, newsRows] = await Promise.all([
      db.execute(
        "SELECT karat, name_ar, name_en, unit, buy_price, sell_price FROM gold_prices WHERE is_active = 1 ORDER BY sort_order ASC"
      ),
      db.execute(
        `SELECT p.id, p.name_ar, p.name_en, p.weight_grams, p.karat, m.slug, m.name_ar AS m_name_ar, m.name_en AS m_name_en
         FROM gold_manufacturer_products p
         JOIN gold_manufacturers m ON m.id = p.manufacturer_id
         WHERE p.is_public = 1 AND m.is_active = 1
         ORDER BY p.sort_order ASC, p.weight_grams ASC
         LIMIT 500`
      ),
      db.execute(
        `SELECT id, title_ar, title_en, summary_ar, summary_en, content_ar, content_en, published_at
         FROM news
         WHERE is_active = 1 AND (published_at IS NULL OR datetime(published_at) <= datetime('now'))
         ORDER BY published_at DESC, id DESC
         LIMIT 200`
      ),
    ]);

    const goldItems: SearchItem[] = [];
    const coinItems: SearchItem[] = [];
    for (const row of priceRows.rows as Record<string, unknown>[]) {
      const karat = String(row.karat ?? "");
      const isCoin = String(row.unit ?? "gram") === "coin";
      if (!matches([karat, row.name_ar, row.name_en], query)) continue;
      const item: SearchItem = {
        id: `price-${karat}`,
        label_ar: String(row.name_ar ?? karat),
        label_en: String(row.name_en ?? karat),
        subtitle_ar: isCoin ? "جنيه/سبيكة" : "سعر الجرام",
        subtitle_en: isCoin ? "Coin / bullion" : "Price per gram",
        href: `/item/${encodeURIComponent(karat)}`,
        meta: `${Number(row.sell_price).toLocaleString("en-US")} EGP`,
      };
      (isCoin ? coinItems : goldItems).push(item);
    }

    const currencies: SearchItem[] = CURRENCIES.filter((currency) =>
      matches([currency.code, currency.name_ar, currency.name_en, currency.symbol], query)
    ).map((currency) => ({
      id: `currency-${currency.code}`,
      label_ar: currency.name_ar,
      label_en: currency.name_en,
      subtitle_ar: "سعر الصرف",
      subtitle_en: "Exchange rate",
      href: `/currency/${currency.code}`,
      meta: currency.code,
    }));

    const products: SearchItem[] = [];
    for (const row of productRows.rows as Record<string, unknown>[]) {
      if (
        !matches(
          [row.name_ar, row.name_en, row.m_name_ar, row.m_name_en, row.slug, row.karat],
          query
        )
      ) {
        continue;
      }
      const manufacturerAr = String(row.m_name_ar || row.m_name_en || "");
      const manufacturerEn = String(row.m_name_en || row.m_name_ar || "");
      products.push({
        id: `product-${row.id}`,
        label_ar: String(row.name_ar || row.name_en),
        label_en: String(row.name_en || row.name_ar),
        subtitle_ar: `${manufacturerAr} · ${Number(row.weight_grams)} جم · ${Number(row.karat)}K`,
        subtitle_en: `${manufacturerEn} · ${Number(row.weight_grams)} g · ${Number(row.karat)}K`,
        href: `/manufacturers#product-${row.id}`,
      });
    }

    const news: SearchItem[] = [];
    for (const row of newsRows.rows as Record<string, unknown>[]) {
      if (
        !matches(
          [
            row.title_ar,
            row.title_en,
            row.summary_ar,
            row.summary_en,
            row.content_ar,
            row.content_en,
          ],
          query
        )
      ) {
        continue;
      }
      const excerptAr = excerptFromContent(String(row.content_ar ?? ""), 90);
      const excerptEn = excerptFromContent(String(row.content_en ?? ""), 90);
      news.push({
        id: `news-${row.id}`,
        label_ar: String(row.title_ar || row.title_en),
        label_en: String(row.title_en || row.title_ar),
        subtitle_ar: excerptAr,
        subtitle_en: excerptEn,
        href: `/news/${row.id}`,
      });
    }

    const comparisons: SearchItem[] = [
      {
        id: "comparison-gold",
        label_ar: "مقارنة أسعار الذهب عبر الزمن",
        label_en: "Compare gold prices over time",
        subtitle_ar: "عيارات وفترات واتجاهات",
        subtitle_en: "Karats, periods and trends",
        href: "/compare",
      },
      {
        id: "comparison-manufacturers",
        label_ar: "مقارنة المصنّعين",
        label_en: "Manufacturer comparison",
        subtitle_ar: "المصنعية والاسترداد وإعادة البيع",
        subtitle_en: "Making charge, cashback and buyback",
        href: "/manufacturers",
      },
      {
        id: "comparison-currencies",
        label_ar: "مقارنة العملات",
        label_en: "Compare currencies",
        subtitle_ar: "أسعار الصرف والتغيرات",
        subtitle_en: "Exchange rates and changes",
        href: "/currency",
      },
    ].filter((entry) =>
      matches([entry.label_ar, entry.label_en, entry.subtitle_ar, entry.subtitle_en], query)
    );

    const groups: SearchGroup[] = (
      [
        ["gold", goldItems],
        ["coins", coinItems],
        ["currencies", currencies],
        ["products", products],
        ["news", news],
        ["comparisons", comparisons],
      ] as Array<[SearchGroup["type"], SearchItem[]]>
    )
      .filter(([, items]) => items.length > 0)
      .map(([type, items]) => ({
        type,
        label_ar: GROUP_LABELS[type].ar,
        label_en: GROUP_LABELS[type].en,
        items: items.slice(0, MAX_PER_GROUP),
      }));

    const total = groups.reduce((sum, group) => sum + group.items.length, 0);
    return NextResponse.json({ query: raw, groups, total });
  } catch (error) {
    console.error("[api/search] error:", error);
    return NextResponse.json({ error: "Search is unavailable right now" }, { status: 500 });
  }
}
