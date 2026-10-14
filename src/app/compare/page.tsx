import type { Metadata } from "next";
import CompareContent from "./compare-content";
import { requirePageEnabled } from "@/lib/page-guard";
import { AdminManageLink } from "@/components/admin/AdminManageLink";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "مقارنة الأسعار | Compare Prices",
  description: "مقارنة أسعار الذهب عبر الفترات الزمنية المختلفة",
};

export default async function ComparePage() {
  await requirePageEnabled("compare");
  return (
    <>
      <CompareContent />
      <AdminManageLink href="/admin/market" />
    </>
  );
}
