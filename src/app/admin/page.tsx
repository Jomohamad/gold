"use client";

import { motion } from "framer-motion";
import {
  DollarSign,
  Megaphone,
  LayoutGrid,
  Plus,
  RefreshCw,
  TrendingUp,
  Activity,
  BarChart3,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { usePrices, useRefreshPrices, useAdminAnnouncements, useAdminSections } from "@/hooks/use-gold";
import { useLanguage } from "@/contexts/language-context";
import { useRouter } from "next/navigation";
import AdminAnalyticsPanel from "./analytics/analytics-panel";
import { useAdminAccess } from "./access-context";

const container = {
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: { staggerChildren: 0.05 } },
};

const item = {
  hidden: { opacity: 0, y: 10 },
  show: { opacity: 1, y: 0 },
};

export default function AdminDashboard() {
  const router = useRouter();
  const { data: pricesData } = usePrices();
  const { data: announcements } = useAdminAnnouncements();
  const { data: sections } = useAdminSections();
  const refreshPrices = useRefreshPrices();
  const { t, lang } = useLanguage();
  const { hasPermission } = useAdminAccess();

  const totalPrices = pricesData?.prices?.length ?? 0;
  const totalAnnouncements = Array.isArray(announcements) ? announcements.length : 0;
  const totalSections = Array.isArray(sections) ? sections.length : 0;

  const analyticsEnabled = (pricesData?.settings?.admin_analytics_enabled ?? "1") !== "0";
  const canSeeAnalytics = hasPermission("analytics") && analyticsEnabled;

  const stats = [
    {
      label: t("admin.dashboard.totalPrices"),
      value: totalPrices,
      icon: DollarSign,
    },
    ...(hasPermission("announcements")
      ? [
          {
            label: t("admin.dashboard.announcements"),
            value: totalAnnouncements,
            icon: Megaphone,
          },
        ]
      : []),
    ...(hasPermission("sections")
      ? [
          {
            label: t("admin.dashboard.sections"),
            value: totalSections,
            icon: LayoutGrid,
          },
        ]
      : []),
  ];

  return (
    <motion.div variants={container} initial="hidden" animate="show" className="flex flex-col gap-6">
      <motion.div variants={item}>
        <h1 className="text-[26px] leading-[1.15] font-semibold tracking-[-0.02em] text-foreground">
          {t("admin.dashboard.title")}
        </h1>
        <p className="mt-1 text-[14px] text-muted-foreground">{t("admin.dashboard.subtitle")}</p>
      </motion.div>

      <motion.div variants={item} className="grid gap-4 sm:grid-cols-3">
        {stats.map((stat) => {
          const Icon = stat.icon;
          return (
            <Card key={stat.label} size="sm" className="bg-card">
              <CardContent className="flex items-center gap-4">
                <div className="flex size-11 shrink-0 items-center justify-center rounded-full bg-secondary">
                  <Icon className="size-5 text-foreground" />
                </div>
                <div>
                  <p className="text-[26px] leading-none font-semibold tabular-nums text-foreground">
                    {stat.value}
                  </p>
                  <p className="mt-1.5 text-[12px] text-muted-foreground">{stat.label}</p>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </motion.div>

      <motion.div variants={item}>
        <Card size="sm" className="bg-card">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-[15px]">
              <Activity className="size-4 text-[var(--apple-blue)]" />
              {t("admin.dashboard.quickActions")}
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2.5">
            {hasPermission("prices") && (
              <Button variant="brand" size="sm" onClick={() => router.push("/admin/prices")}>
                <Plus className="size-3.5" />
                {t("admin.dashboard.addPrice")}
              </Button>
            )}
            <Button
              variant="outline"
              size="sm"
              disabled={refreshPrices.isPending}
              onClick={() => refreshPrices.mutate()}
            >
              <RefreshCw className={`size-3.5 ${refreshPrices.isPending ? "animate-spin" : ""}`} />
              {t("admin.dashboard.refreshPrices")}
            </Button>
            {hasPermission("announcements") && (
              <Button variant="outline" size="sm" onClick={() => router.push("/admin/announcements")}>
                <Plus className="size-3.5" />
                {t("admin.dashboard.addAnnouncement")}
              </Button>
            )}
            {hasPermission("sections") && (
              <Button variant="outline" size="sm" onClick={() => router.push("/admin/sections")}>
                <Plus className="size-3.5" />
                {t("admin.dashboard.addSection")}
              </Button>
            )}
          </CardContent>
        </Card>
      </motion.div>

      {canSeeAnalytics && (
        <>
          <motion.div variants={item}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex size-10 items-center justify-center rounded-full bg-secondary">
                  <BarChart3 className="size-5 text-foreground" />
                </div>
                <div>
                  <h2 className="text-[19px] leading-snug font-semibold tracking-[-0.02em] text-foreground">
                    {t("admin.nav.analytics")}
                  </h2>
                  <p className="text-[13px] text-muted-foreground">
                    {lang === "ar"
                      ? "بيانات فعلية من أحداث التتبع المسجلة في قاعدة البيانات"
                      : "Real figures from events recorded in the database"}
                  </p>
                </div>
              </div>
              <Button variant="link" size="sm" onClick={() => router.push("/admin/analytics")}>
                {lang === "ar" ? "عرض التحليلات" : "View full analytics"}
              </Button>
            </div>
          </motion.div>

          {/* The same component rendered by /admin/analytics, so there is one
              analytics implementation rather than two copies that can drift. */}
          <motion.div variants={item}>
            <AdminAnalyticsPanel />
          </motion.div>
        </>
      )}

      {pricesData?.prices && pricesData.prices.length > 0 && (
        <motion.div variants={item}>
          <Card size="sm" className="bg-card">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-[15px]">
                <TrendingUp className="size-4 text-[var(--apple-blue)]" />
                {t("admin.dashboard.latestPrices")}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {pricesData.prices.slice(0, 6).map((price) => (
                  <div
                    key={price.id}
                    className="flex items-center justify-between rounded-[16px] border border-border bg-[var(--apple-paper-frost)] px-3.5 py-3"
                  >
                    <div>
                      <p className="text-[13px] font-medium text-foreground">{price.name_en}</p>
                      <p className="text-[11px] text-muted-foreground">{price.karat}</p>
                    </div>
                    <div className="text-end">
                      <p className="text-[13px] font-semibold tabular-nums text-foreground">
                        {price.buy_price.toLocaleString()}
                      </p>
                      <p className="text-[11px] text-muted-foreground">EGP</p>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </motion.div>
      )}
    </motion.div>
  );
}
