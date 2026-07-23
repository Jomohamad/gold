import type { Metadata } from "next";
import CompareContent from "./compare-content";

export const metadata: Metadata = {
  title: "مقارنة الأسعار | Compare Prices",
  description: "مقارنة أسعار الذهب عبر الفترات الزمنية المختلفة",
};

export default function ComparePage() {
  return <CompareContent />;
}
