import type { Metadata } from "next";
import AnalyticsContent from "./analytics-content";

export const metadata: Metadata = {
  title: "تحليلات الأسعار | Analytics",
  description: "تحليلات وإحصائيات شاملة لأسعار الذهب في مصر",
};

export default function AnalyticsPage() {
  return <AnalyticsContent />;
}
