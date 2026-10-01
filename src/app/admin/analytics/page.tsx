"use client";

import { BarChart3 } from "lucide-react";
import AdminAnalyticsPanel from "./analytics-panel";
import { useLanguage } from "@/contexts/language-context";

export default function AdminAnalyticsPage() {
  const { lang } = useLanguage();

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <div className="flex size-10 items-center justify-center rounded-xl bg-[#FBBF24]/10">
          <BarChart3 className="size-5 text-[#FBBF24]" />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-foreground">
            {lang === "ar" ? "التحليلات" : "Analytics"}
          </h1>
          <p className="text-sm text-muted-foreground">
            {lang === "ar"
              ? "بيانات فعلية من أحداث التتبع المسجلة في قاعدة البيانات"
              : "Real figures from events recorded in the database"}
          </p>
        </div>
      </div>

      <AdminAnalyticsPanel />
    </div>
  );
}