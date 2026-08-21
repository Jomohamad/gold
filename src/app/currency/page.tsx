import type { Metadata } from "next";
import CurrencyPageClient from "./currency-client";

export const metadata: Metadata = {
  title: "تحويل ومقارنة العملات",
  description:
    "حوّل بين العملات المدعومة وقارن قيمها بأسعار صرف حية ومحدّثة تلقائياً، مع جدول مقارنة مقابل العملة الأساسية.",
};

export default function CurrencyPage() {
  return <CurrencyPageClient />;
}
