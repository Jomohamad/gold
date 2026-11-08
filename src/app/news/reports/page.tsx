import type { Metadata } from "next";
import { requirePageEnabled } from "@/lib/page-guard";
import { getServerTranslator } from "@/lib/server-language";
import { allItemMeta } from "@/lib/item-reports";
import { emptyItemReport, type PersistentItemReport } from "@/lib/persistent-report-core";
import { listPersistentItemReports } from "@/lib/persistent-item-reports";
import ReportsContent from "./reports-content";
import { toPublicHref } from "@/lib/url-obfuscation";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { lang, t } = await getServerTranslator();
  return {
    title: t("seo.newsReports.title"),
    description: t("seo.newsReports.description"),
    alternates: { canonical: toPublicHref("/news/reports") },
    openGraph: {
      title: t("seo.newsReports.title"),
      description: t("seo.newsReports.description"),
      locale: lang === "ar" ? "ar_EG" : "en_US",
    },
  };
}

/**
 * Directory of the persistent per-item reports. One row per supported karat,
 * coin, metal and currency; a stable URL for each. Nothing is generated here:
 * the list reflects stored reports and shows an explicit unavailable state for
 * an item that has no recorded data yet.
 */
export default async function NewsReportsPage() {
  // The guard and the stored report read are independent; running them together
  // avoids serialising two database round-trips on every navigation.
  const [, stored] = await Promise.all([
    requirePageEnabled("news"),
    listPersistentItemReports(),
  ]);
  const byKey = new Map(stored.map((report) => [`${report.kind}:${report.key}`, report]));

  const resolve = (kind: "gold" | "currency"): PersistentItemReport[] =>
    allItemMeta(kind).map(
      (meta) => byKey.get(`${meta.kind}:${meta.key}`) ?? emptyItemReport(meta)
    );

  return <ReportsContent gold={resolve("gold")} currency={resolve("currency")} />;
}
