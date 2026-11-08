import { NextRequest, NextResponse } from "next/server";
import { ensureInitialized, getDb } from "@/lib/db";
import { isPageEnabled } from "@/lib/page-guard";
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

type SearchGroupType =
  | "pinned"
  | "gold"
  | "coins"
  | "currencies"
  | "products"
  | "news"
  | "comparisons";

type SearchGroup = {
  type: SearchGroupType;
  label_ar: string;
  label_en: string;
  items: SearchItem[];
};

const GROUP_LABELS: Record<SearchGroupType, { ar: string; en: string }> = {
  pinned: { ar: "المثبّتة", en: "Pinned" },
  gold: { ar: "الذهب", en: "Gold" },
  coins: { ar: "الجنيهات والسبائك", en: "Coins & bullion" },
  currencies: { ar: "العملات", en: "Currencies" },
  products: { ar: "منتجات المصنّعين", en: "Manufacturer products" },
  news: { ar: "الأخبار", en: "News" },
  comparisons: { ar: "المقارنات", en: "Comparisons" },
};

const MAX_PER_GROUP = 5;
const MAX_PIN_IDS = 60;
/** Only a genuinely relevant pinned match is promoted above normal results. */
const PIN_PROMOTE_SCORE = 70;

function matches(haystack: Array<unknown>, query: string): boolean {
  return haystack.some((value) =>
    String(value ?? "")
      .toLowerCase()
      .includes(query)
  );
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Relevance used only for ordering results that already matched. Exact label or
 * code matches always outrank prefix, word-start and substring matches, so a
 * pin can never lift an unrelated item above a strong exact hit.
 */
function relevance(item: SearchItem, query: string): number {
  const fields = [
    item.label_ar,
    item.label_en,
    item.subtitle_ar,
    item.subtitle_en,
    item.meta,
  ];
  let best = 0;
  for (const field of fields) {
    const value = String(field ?? "").toLowerCase().trim();
    if (!value) continue;
    if (value === query) best = Math.max(best, 100);
    else if (value.startsWith(query)) best = Math.max(best, 80);
    else if (new RegExp(`(^|[\\s\\-/(])${escapeRegExp(query)}`).test(value)) {
      best = Math.max(best, 70);
    } else if (value.includes(query)) best = Math.max(best, 50);
  }
  return best;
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
  // Pins are supplied by the caller for its own session only (guest storage or
  // its authenticated saved-items list). They are used for ordering and are
  // never echoed back, stored or read from another user's account.
  const pinIds = new Set(
    (url.searchParams.get("pins") ?? "")
      .split(",")
      .map((value) => value.trim())
      .filter(Boolean)
      .slice(0, MAX_PIN_IDS)
  );
  if (query.length < 2) {
    return NextResponse.json({ query: raw, groups: [], total: 0 });
  }

  try {
    await ensureInitialized();
    const db = getDb();
    // The navbar overlay opens from any page, so visibility is enforced per
    // result group rather than by disabling the whole endpoint: hiding /news
    // removes the news group (titles and excerpts), hiding /manufacturers or
    // /compare removes products and those comparison links. Exchange-rate data
    // stays, because it is rendered on the always-visible homepage anyway.
    const [newsEnabled, compareEnabled, manufacturersEnabled] = await Promise.all([
      isPageEnabled("news"),
      isPageEnabled("compare"),
      isPageEnabled("manufacturers"),
    ]);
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
    ].filter((entry) => {
      // Drop links to pages the owner has switched off.
      if (entry.href === "/compare") return compareEnabled;
      if (entry.href === "/manufacturers") return manufacturersEnabled;
      return true;
    }).filter((entry) =>
      matches([entry.label_ar, entry.label_en, entry.subtitle_ar, entry.subtitle_en], query)
    );

    const scored = (items: SearchItem[]) =>
      items
        .map((item, index) => ({ item, index, score: relevance(item, query) }))
        .sort((a, b) => b.score - a.score || a.index - b.index)
        .map((entry) => entry.item);

    const baseGroups: Array<[SearchGroupType, SearchItem[]]> = [
      ["gold", goldItems],
      ["coins", coinItems],
      ["currencies", currencies],
      ["products", manufacturersEnabled ? products : []],
      ["news", newsEnabled ? news : []],
      ["comparisons", comparisons],
    ];

    const pinnedItems: SearchItem[] = [];
    const pinnedKeys = new Set<string>();
    for (const [, items] of baseGroups) {
      for (const item of items) {
        if (pinIds.has(item.id) && relevance(item, query) >= PIN_PROMOTE_SCORE) {
          pinnedItems.push(item);
          pinnedKeys.add(item.id);
        }
      }
    }

    const groups: SearchGroup[] = [];
    if (pinnedItems.length > 0) {
      groups.push({
        type: "pinned",
        label_ar: GROUP_LABELS.pinned.ar,
        label_en: GROUP_LABELS.pinned.en,
        items: scored(pinnedItems).slice(0, MAX_PER_GROUP),
      });
    }

    for (const [type, items] of baseGroups) {
      const remaining = items.filter((item) => !pinnedKeys.has(item.id));
      if (remaining.length === 0) continue;
      groups.push({
        type,
        label_ar: GROUP_LABELS[type].ar,
        label_en: GROUP_LABELS[type].en,
        items: scored(remaining).slice(0, MAX_PER_GROUP),
      });
    }

    const total = groups.reduce((sum, group) => sum + group.items.length, 0);
    return NextResponse.json({ query: raw, groups, total });
  } catch (error) {
    console.error("[api/search] error:", error);
    return NextResponse.json({ error: "Search is unavailable right now" }, { status: 500 });
  }
}
