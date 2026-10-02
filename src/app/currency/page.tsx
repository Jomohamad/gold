import type { Metadata } from "next";
import CurrencyPageClient from "./currency-client";
import { requirePageEnabled } from "@/lib/page-guard";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "تحويل ومقارنة العملات",
  description:
    "حوّل بين العملات المدعومة وقارن قيمها بأسعار صرف حية ومحدّثة تلقائياً، مع جدول مقارنة مقابل العملة الأساسية.",
};

export default async function CurrencyPage() {
  await requirePageEnabled("currency");
  return <CurrencyPageClient />;
}
