import type { Metadata } from "next";
import AnalyticsContent from "./analytics-content";
import { requirePageEnabled } from "@/lib/page-guard";
import { AdminManageLink } from "@/components/admin/AdminManageLink";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "تحليلات الأسعار | Analytics",
  description: "تحليلات وإحصائيات شاملة لأسعار الذهب في مصر",
};

/**
 * Public price analysis built from recorded `price_history` rows only.
 *
 * This page never shows visitor analytics: those figures live behind the admin
 * section. Its visibility is controlled by `page_analytics_enabled` and enforced
 * on the server by the page guard plus the proxy.
 */
export default async function AnalyticsPage() {
  await requirePageEnabled("analytics");

  return (
    <>
      <AnalyticsContent />
      <AdminManageLink href="/admin/market" />
    </>
  );
}