import type { Metadata } from "next";
import { requirePageEnabled } from "@/lib/page-guard";
import { allItemMeta } from "@/lib/item-reports";
import { emptyItemReport, type PersistentItemReport } from "@/lib/persistent-report-core";
import { listPersistentItemReports } from "@/lib/persistent-item-reports";
import ReportsContent from "./reports-content";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "تقارير أسعار الذهب والعملات | Gold & Currency Price Reports",
  description:
    "تقرير دائم لكل عيار وعملة برابط ثابت، يُحدَّث في مكانه عند تسجيل سعر جديد، مبني على القراءات الفعلية فقط.",
  alternates: { canonical: "/news/reports" },
};

/**
 * Directory of the persistent per-item reports. One row per supported karat,
 * coin, metal and currency; a stable URL for each. Nothing is generated here:
 * the list reflects stored reports and shows an explicit unavailable state for
 * an item that has no recorded data yet.
 */
export default async function NewsReportsPage() {
  await requirePageEnabled("news");

  const stored = await listPersistentItemReports();
  const byKey = new Map(stored.map((report) => [`${report.kind}:${report.key}`, report]));

  const resolve = (kind: "gold" | "currency"): PersistentItemReport[] =>
    allItemMeta(kind).map(
      (meta) => byKey.get(`${meta.kind}:${meta.key}`) ?? emptyItemReport(meta)
    );

  return <ReportsContent gold={resolve("gold")} currency={resolve("currency")} />;
}
