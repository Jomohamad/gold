import type { MetadataRoute } from "next";
import { ensureInitialized, getDb } from "@/lib/db";
import { parseTimestamp } from "@/lib/daily-report-core";
import { allItemMeta } from "@/lib/item-reports";
import { persistentItemReportPath } from "@/lib/persistent-report-core";
import { toPublicHref } from "@/lib/url-obfuscation";

const BASE_URL = "https://egoldlive.com";
const CURRENCY_CODES = ["EGP", "USD", "SAR", "AED", "EUR"];

// The sitemap must include articles published after the build (notably the
// automatic daily report). Rendering it per request keeps new URLs visible to
// crawlers immediately instead of freezing the build-time article list.
export const dynamic = "force-dynamic";

interface NewsSitemapRow {
  id: number;
  updated_at: string | null;
  published_at: string | null;
}

async function publishedNews(): Promise<NewsSitemapRow[]> {
  try {
    await ensureInitialized();
    const db = getDb();
    const result = await db.execute(
      `SELECT id, updated_at, published_at
       FROM news
       WHERE is_active = 1
         AND (published_at IS NULL OR datetime(published_at) <= datetime('now'))
       ORDER BY published_at DESC, id DESC
       LIMIT 1000`
    );
    return result.rows.map((raw) => {
      const row = raw as Record<string, unknown>;
      return {
        id: Number(row.id),
        updated_at: typeof row.updated_at === "string" ? row.updated_at : null,
        published_at: typeof row.published_at === "string" ? row.published_at : null,
      };
    });
  } catch (error) {
    // The sitemap is a public, best-effort document. A database hiccup should
    // not turn the whole sitemap into a 500 response, so static routes remain.
    console.error("[sitemap] could not load news articles:", error);
    return [];
  }
}

function asDate(...values: Array<string | null>): Date {
  for (const value of values) {
    if (!value) continue;
    const time = parseTimestamp(value);
    if (time !== null) return new Date(time);
  }
  return new Date();
}

/**
 * The sitemap lists each item's stable report URL exactly once. Date-scoped
 * report URLs still resolve for old links, but they canonicalise to these
 * stable pages, so listing them too would only create duplicates.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const lastModified = new Date();
  const news = await publishedNews();
  const goldItems = allItemMeta("gold");
  const currencyItems = allItemMeta("currency");

  const entries: MetadataRoute.Sitemap = [
    {
      url: BASE_URL,
      lastModified,
      changeFrequency: "hourly",
      priority: 1,
    },
    {
      url: `${BASE_URL}/news`,
      lastModified,
      changeFrequency: "daily",
      priority: 0.9,
    },
    ...news.map(
      (article): MetadataRoute.Sitemap[number] => ({
        url: `${BASE_URL}/news/${article.id}`,
        lastModified: asDate(article.updated_at, article.published_at),
        changeFrequency: "weekly",
        priority: 0.6,
      })
    ),
    {
      url: `${BASE_URL}/news/reports`,
      lastModified,
      changeFrequency: "daily",
      priority: 0.7,
    },
    {
      url: `${BASE_URL}/news/analytics`,
      lastModified,
      changeFrequency: "weekly",
      priority: 0.5,
    },
    ...goldItems.map(
      (item): MetadataRoute.Sitemap[number] => ({
        url: `${BASE_URL}${persistentItemReportPath(item.kind, item.key)}`,
        lastModified,
        changeFrequency: "daily",
        priority: 0.6,
      })
    ),
    ...currencyItems.map(
      (item): MetadataRoute.Sitemap[number] => ({
        url: `${BASE_URL}${persistentItemReportPath(item.kind, item.key)}`,
        lastModified,
        changeFrequency: "daily",
        priority: 0.6,
      })
    ),
    {
      url: `${BASE_URL}/charts`,
      lastModified,
      changeFrequency: "daily",
      priority: 0.8,
    },
    {
      url: `${BASE_URL}/calculators`,
      lastModified,
      changeFrequency: "weekly",
      priority: 0.8,
    },
    {
      url: `${BASE_URL}/compare`,
      lastModified,
      changeFrequency: "daily",
      priority: 0.7,
    },
    {
      url: `${BASE_URL}/manufacturers`,
      lastModified,
      changeFrequency: "weekly",
      priority: 0.7,
    },
    {
      url: `${BASE_URL}/history`,
      lastModified,
      changeFrequency: "daily",
      priority: 0.6,
    },
    {
      url: `${BASE_URL}/currency`,
      lastModified,
      changeFrequency: "daily",
      priority: 0.7,
    },
    ...CURRENCY_CODES.map(
      (code): MetadataRoute.Sitemap[number] => ({
        url: `${BASE_URL}/currency/${code}`,
        lastModified,
        changeFrequency: "daily",
        priority: 0.6,
      })
    ),
    {
      url: `${BASE_URL}/faq`,
      lastModified,
      changeFrequency: "monthly",
      priority: 0.4,
    },
    {
      url: `${BASE_URL}/about`,
      lastModified,
      changeFrequency: "monthly",
      priority: 0.3,
    },
    {
      url: `${BASE_URL}/contact`,
      lastModified,
      changeFrequency: "monthly",
      priority: 0.3,
    },
    {
      url: `${BASE_URL}/privacy`,
      lastModified,
      changeFrequency: "yearly",
      priority: 0.2,
    },
    {
      url: `${BASE_URL}/terms`,
      lastModified,
      changeFrequency: "yearly",
      priority: 0.2,
    },
  ];

  // Every public address is rewritten to its opaque form. The homepage is the
  // only URL that stays readable, and `toPublicHref` returns it unchanged.
  return entries.map((entry) => {
    if (entry.url !== BASE_URL && !entry.url.startsWith(`${BASE_URL}/`)) {
      return entry;
    }
    const path = entry.url === BASE_URL ? "/" : entry.url.slice(BASE_URL.length);
    return { ...entry, url: `${BASE_URL}${toPublicHref(path)}` };
  });
}
