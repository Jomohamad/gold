import type { Metadata } from "next";
import { requirePageEnabled } from "@/lib/page-guard";
import ManufacturersPageContent from "./manufacturers-page-content";

export const metadata: Metadata = {
  title: "مقارنة مصنّعي الذهب | ذهب",
  description:
    "قارن رسوم المصنعية والاسترداد النقدي وفروق سعر إعادة البيع بين مصنّعي السبائك والعملات الذهبية في مصر، ببيانات موثّقة المصدر وتاريخ تحقق واضح.",
};

export default async function ManufacturersPage() {
  await requirePageEnabled("manufacturers");
  return <ManufacturersPageContent />;
}
