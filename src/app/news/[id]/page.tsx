import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getDb, ensureInitialized } from "@/lib/db";
import { requirePageEnabled } from "@/lib/page-guard";
import { getServerTranslator } from "@/lib/server-language";
import { excerptFromContent, sanitizeUrl } from "@/lib/news-content";
import { parseTimestamp, type DailyReportData } from "@/lib/daily-report-core";
import { toPublicHref } from "@/lib/url-obfuscation";
import NewsArticleClient from "./news-article-client";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

interface ArticleRow {
  id: number;
  title_ar: string;
  title_en: string;
  summary_ar: string;
  summary_en: string;
  content_ar: string;
  content_en: string;
  image_url: string | null;
  source_url: string | null;
  published_at: string;
  updated_at: string | null;
}

const SITE_URL = "https://egoldlive.com";

async function loadArticle(id: number): Promise<ArticleRow | null> {
  await ensureInitialized();
  const db = getDb();
  const result = await db.execute(
    `SELECT id, title_ar, title_en, summary_ar, summary_en, content_ar, content_en,
            image_url, source_url, is_active, published_at, created_at, updated_at
     FROM news
     WHERE id = ? AND is_active = 1
       AND (published_at IS NULL OR datetime(published_at) <= datetime('now'))`,
    [id]
  );

  const row = result.rows[0] as Record<string, unknown> | undefined;
  if (!row) return null;

  return {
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
    updated_at: typeof row.updated_at === "string" ? row.updated_at : null,
  };
}

function parseId(raw: string): number | null {
  const value = Number(raw);
  return Number.isInteger(value) && value > 0 ? value : null;
}

/**
 * Load the stored report payload that belongs to this article, if any.
 * Reports written before currency/chart fields existed still parse; the reader
 * simply has fewer optional sections.
 */
async function loadReport(newsId: number): Promise<DailyReportData | null> {
  await ensureInitialized();
  const db = getDb();
  const result = await db.execute(
    "SELECT data_json FROM daily_market_reports WHERE news_id = ? LIMIT 1",
    [newsId]
  );
  const row = result.rows[0] as Record<string, unknown> | undefined;
  if (!row) return null;
  try {
    const parsed = JSON.parse(String(row.data_json)) as unknown;
    if (!parsed || typeof parsed !== "object") return null;
    const report = parsed as DailyReportData;
    if (typeof report.report_date !== "string" || typeof report.range?.start !== "string") {
      return null;
    }
    return report;
  } catch {
    return null;
  }
}

function isoDate(value: string | null): string | undefined {
  if (!value) return undefined;
  const time = parseTimestamp(value);
  return time === null ? undefined : new Date(time).toISOString();
}

function articleTitle(article: ArticleRow, lang: "ar" | "en" = "ar"): string {
  return lang === "ar"
    ? article.title_ar || article.title_en
    : article.title_en || article.title_ar;
}

function articleDescription(article: ArticleRow, lang: "ar" | "en" = "ar"): string {
  return lang === "ar"
    ? article.summary_ar ||
        article.summary_en ||
        excerptFromContent(article.content_ar || article.content_en, 180)
    : article.summary_en ||
        article.summary_ar ||
        excerptFromContent(article.content_en || article.content_ar, 180);
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const { lang, t } = await getServerTranslator();
  const numericId = parseId(id);
  if (numericId === null) return { title: t("seo.article.notFound") };

  const article = await loadArticle(numericId);
  if (!article) return { title: t("seo.article.notFound") };

  const canonical = toPublicHref(`/news/${article.id}`);
  const title = articleTitle(article, lang);
  const description = articleDescription(article, lang);
  const image = sanitizeUrl(article.image_url ?? "", true);
  const published = isoDate(article.published_at);
  const modified = isoDate(article.updated_at) ?? published;

  return {
    title,
    description,
    alternates: { canonical },
    robots: { index: true, follow: true },
    openGraph: {
      type: "article",
      title,
      description,
      url: `${SITE_URL}${canonical}`,
      siteName: lang === "ar" ? "ذهب" : "Dhahab",
      locale: lang === "ar" ? "ar_EG" : "en_US",
      publishedTime: published,
      modifiedTime: modified,
      images: image
        ? [{ url: image, alt: title }]
        : [{ url: "/og-image.png", width: 1200, height: 630, alt: title }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: image ? [image] : ["/og-image.png"],
    },
  };
}

export default async function NewsArticlePage({ params }: Props) {
  await requirePageEnabled("news");
  const { id } = await params;
  const numericId = parseId(id);
  if (numericId === null) notFound();

  const article = await loadArticle(numericId);
  if (!article) notFound();

  const report = await loadReport(article.id);
  const { lang, t } = await getServerTranslator();

  const title = articleTitle(article, lang);
  const description = articleDescription(article, lang);
  const image = sanitizeUrl(article.image_url ?? "", true);
  const published = isoDate(article.published_at);
  const modified = isoDate(article.updated_at) ?? published;

  const articleUrl = `${SITE_URL}${toPublicHref(`/news/${article.id}`)}`;
  const newsUrl = `${SITE_URL}${toPublicHref("/news")}`;

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "NewsArticle",
        "@id": `${articleUrl}#article`,
        headline: title,
        name: title,
        description,
        url: articleUrl,
        mainEntityOfPage: {
          "@type": "WebPage",
          "@id": articleUrl,
        },
        datePublished: published,
        dateModified: modified,
        inLanguage: lang === "ar" ? "ar-EG" : "en-US",
        isAccessibleForFree: true,
        ...(image ? { image: [image] } : {}),
        author: { "@id": `${SITE_URL}/#organization` },
        publisher: { "@id": `${SITE_URL}/#organization` },
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          {
            "@type": "ListItem",
            position: 1,
            name: t("nav.home"),
            item: SITE_URL,
          },
          {
            "@type": "ListItem",
            position: 2,
            name: t("nav.news"),
            item: newsUrl,
          },
          {
            "@type": "ListItem",
            position: 3,
            name: title,
            item: articleUrl,
          },
        ],
      },
    ],
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c"),
        }}
      />
      <NewsArticleClient
        article={{
          id: article.id,
          title_ar: article.title_ar,
          title_en: article.title_en,
          summary_ar: article.summary_ar,
          summary_en: article.summary_en,
          content_ar: article.content_ar,
          content_en: article.content_en,
          image_url: article.image_url,
          source_url: article.source_url,
          published_at: article.published_at,
        }}
        report={report}
      />
    </>
  );
}
