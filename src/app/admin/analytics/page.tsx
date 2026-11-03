"use client";

import { BarChart3, ShieldOff } from "lucide-react";
import AdminAnalyticsPanel from "./analytics-panel";
import { useLanguage } from "@/contexts/language-context";
import { useGoldPrices } from "@/hooks/use-gold";
import Link from "next/link";

export default function AdminAnalyticsPage() {
  const { lang } = useLanguage();
  const { data } = useGoldPrices();
  const disabled = (data?.settings?.admin_analytics_enabled ?? "1") === "0";

  if (disabled) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-border bg-card py-20 text-center">
        <ShieldOff className="size-10 text-muted-foreground/50" />
        <p className="text-[17px] leading-snug font-semibold tracking-[-0.02em] text-foreground">
          {lang === "ar" ? "قسم التحليلات معطّل" : "Analytics is disabled"}
        </p>
        <p className="max-w-md text-sm text-muted-foreground">
          {lang === "ar"
            ? "إحصائيات الزوار غير متاحة حاليًا. يمكنك تفعيلها من إدارة الصفحات."
            : "Visitor analytics is currently unavailable. You can enable it from Pages management."}
        </p>
        <Link href="/admin/pages" className="text-sm font-medium text-[var(--apple-blue)] hover:underline">
          {lang === "ar" ? "إدارة الصفحات" : "Pages management"}
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <div className="flex size-10 items-center justify-center rounded-full bg-secondary">
          <BarChart3 className="size-5 text-[var(--apple-blue)]" />
        </div>
        <div>
          <h1 className="text-[28px] leading-[1.1] font-semibold tracking-[-0.02em] text-foreground">
            {lang === "ar" ? "التحليلات" : "Analytics"}
          </h1>
          <p className="text-sm text-muted-foreground">
            {lang === "ar"
              ? "بيانات فعلية من أحداث مسجلة في قاعدة البيانات"
              : "Real figures from events recorded in the database"}
          </p>
        </div>
      </div>

      <AdminAnalyticsPanel />
    </div>
  );
}