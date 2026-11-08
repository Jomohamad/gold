import type { Metadata } from "next";
import { requirePageEnabled } from "@/lib/page-guard";
import { getServerTranslator } from "@/lib/server-language";
import { AdminManageLink } from "@/components/admin/AdminManageLink";
import { NewsTabs } from "@/components/news/news-tabs";
import AnalyticsContent from "@/app/analytics/analytics-content";
import { toPublicHref } from "@/lib/url-obfuscation";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { lang, t } = await getServerTranslator();
  return {
    title: t("seo.newsAnalytics.title"),
    description: t("seo.newsAnalytics.description"),
    alternates: { canonical: toPublicHref("/news/analytics") },
    openGraph: {
      title: t("seo.newsAnalytics.title"),
      description: t("seo.newsAnalytics.description"),
      locale: lang === "ar" ? "ar_EG" : "en_US",
    },
  };
}

/**
 * Analytics is part of the News section now. The route is separate (rather than
 * an in-page iframe) so every figure keeps its own crawlable URL, and the old
 * `/analytics` address permanently redirects here.
 */
export default async function NewsAnalyticsPage() {
  await Promise.all([
    requirePageEnabled("news"),
    requirePageEnabled("analytics"),
  ]);

  return (
    <>
      <div className="mx-auto max-w-7xl px-4 pt-10 sm:px-6 lg:px-8">
        <NewsTabs active="analytics" />
      </div>
      <AnalyticsContent />
      <AdminManageLink href="/admin/market" />
    </>
  );
}
