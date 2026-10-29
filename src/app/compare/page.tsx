import type { Metadata } from "next";
import CompareContent from "./compare-content";
import { requirePageEnabled } from "@/lib/page-guard";
import { AdminManageLink } from "@/components/admin/AdminManageLink";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "مقارنة الأسعار | Compare Prices",
  description:
    "قارن العيارات والعملات ومنتجات المصنعين عبر 24 ساعة و7 و30 و90 يوماً وسنة، بالقيمة أو نسبة التغيير أو المؤشر، بناءً على أسعار مسجلة فعلياً.",
  alternates: { canonical: "/compare" },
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
