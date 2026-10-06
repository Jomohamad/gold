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
  show: { opacity: 1, transition: { staggerChildren: 0.06 } },
};

const item = {
  hidden: { opacity: 0, y: 12 },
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
      color: "text-[#FBBF24]",
      bg: "bg-[#FBBF24]/10",
    },
    ...(hasPermission("announcements")
      ? [
          {
            label: t("admin.dashboard.announcements"),
            value: totalAnnouncements,
            icon: Megaphone,
            color: "text-blue-400",
            bg: "bg-blue-400/10",
          },
        ]
      : []),
    ...(hasPermission("sections")
      ? [
          {
            label: t("admin.dashboard.sections"),
            value: totalSections,
            icon: LayoutGrid,
            color: "text-emerald-400",
            bg: "bg-emerald-400/10",
          },
        ]
      : []),
  ];

  return (
    <motion.div variants={container} initial="hidden" animate="show" className="flex flex-col gap-6">
      <motion.div variants={item}>
        <h1 className="text-xl font-bold text-foreground">{t("admin.dashboard.title")}</h1>
        <p className="text-sm text-muted-foreground">{t("admin.dashboard.subtitle")}</p>
      </motion.div>

      <motion.div variants={item} className="grid gap-4 sm:grid-cols-3">
        {stats.map((stat) => {
          const Icon = stat.icon;
          return (
            <Card key={stat.label} className="border-border/50 bg-card/50 backdrop-blur-sm">
              <CardContent className="flex items-center gap-4">
                <div className={`flex size-11 shrink-0 items-center justify-center rounded-xl ${stat.bg}`}>
                  <Icon className={`size-5 ${stat.color}`} />
                </div>
                <div>
                  <p className="text-2xl font-bold text-foreground">{stat.value}</p>
                  <p className="text-xs text-muted-foreground">{stat.label}</p>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </motion.div>

      <motion.div variants={item}>
        <Card className="border-border/50 bg-card/50 backdrop-blur-sm">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm">
              <Activity className="size-4 text-[#FBBF24]" />
              {t("admin.dashboard.quickActions")}
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-3">
            {hasPermission("prices") && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => router.push("/admin/prices")}
                className="gap-1.5 border-[#FBBF24]/20 text-[#FBBF24] hover:bg-[#FBBF24]/10"
              >
                <Plus className="size-3.5" />
                {t("admin.dashboard.addPrice")}
              </Button>
            )}
            <Button
              variant="outline"
              size="sm"
              disabled={refreshPrices.isPending}
              onClick={() => refreshPrices.mutate()}
              className="gap-1.5"
            >
              <RefreshCw className={`size-3.5 ${refreshPrices.isPending ? "animate-spin" : ""}`} />
              {t("admin.dashboard.refreshPrices")}
            </Button>
            {hasPermission("announcements") && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => router.push("/admin/announcements")}
                className="gap-1.5"
              >
                <Plus className="size-3.5" />
                {t("admin.dashboard.addAnnouncement")}
              </Button>
            )}
            {hasPermission("sections") && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => router.push("/admin/sections")}
                className="gap-1.5"
              >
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
                <div className="flex size-10 items-center justify-center rounded-xl bg-[#FBBF24]/10">
                  <BarChart3 className="size-5 text-[#FBBF24]" />
                </div>
                <div>
                  <h2 className="text-xl font-bold text-foreground">{t("admin.nav.analytics")}</h2>
                  <p className="text-sm text-muted-foreground">
                    {lang === "ar"
                      ? "بيانات فعلية من أحداث التتبع المسجلة في قاعدة البيانات"
                      : "Real figures from events recorded in the database"}
                  </p>
                </div>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => router.push("/admin/analytics")}
                className="gap-1.5"
              >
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
          <Card className="border-border/50 bg-card/50 backdrop-blur-sm">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-sm">
                <TrendingUp className="size-4 text-[#FBBF24]" />
                {t("admin.dashboard.latestPrices")}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {pricesData.prices.slice(0, 6).map((price) => (
                  <div
                    key={price.id}
                    className="flex items-center justify-between rounded-lg border border-border/50 bg-muted/30 px-3 py-2.5"
                  >
                    <div>
                      <p className="text-sm font-medium text-foreground">{price.name_en}</p>
                      <p className="text-xs text-muted-foreground">{price.karat}</p>
                    </div>
                    <div className="text-left">
                      <p className="text-sm font-semibold text-[#FBBF24]">{price.buy_price.toLocaleString()}</p>
                      <p className="text-xs text-muted-foreground">EGP</p>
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
