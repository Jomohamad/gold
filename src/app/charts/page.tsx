import type { Metadata } from "next";
import ChartsPageClient from "./charts-client";
import { requirePageEnabled } from "@/lib/page-guard";
import { AdminManageLink } from "@/components/admin/AdminManageLink";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "الرسوم البيانية لأسعار الذهب",
  description:
    "رسوم بيانية تفاعلية توضح تطور أسعار الشراء والبيع لكل عيارات الذهب في السوق المصري عبر فترات زمنية مختلفة، مع إمكانية تصدير البيانات.",
};

export default async function ChartsPage() {
  await requirePageEnabled("charts");
  return (
    <>
      <ChartsPageClient />
      <AdminManageLink href="/admin/market" />
    </>
  );
}
