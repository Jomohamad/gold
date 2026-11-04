import type { Metadata } from "next";
import { requirePageEnabled } from "@/lib/page-guard";
import { AdminManageLink } from "@/components/admin/AdminManageLink";
import { NewsTabs } from "@/components/news/news-tabs";
import AnalyticsContent from "@/app/analytics/analytics-content";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "تحليلات أسعار الذهب | Gold Price Analytics",
  description:
    "تحليلات وإحصائيات لأسعار الذهب في مصر مبنية على القراءات المسجلة فعليًا، داخل قسم الأخبار.",
  alternates: { canonical: "/news/analytics" },
};

/**
 * Analytics is part of the News section now. The route is separate (rather than
 * an in-page iframe) so every figure keeps its own crawlable URL, and the old
 * `/analytics` address permanently redirects here.
 */
export default async function NewsAnalyticsPage() {
  await requirePageEnabled("news");
  await requirePageEnabled("analytics");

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
