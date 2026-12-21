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
  Timer,
  Users,
  Search,
  Radio,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { usePrices, useRefreshPrices, useAdminAnnouncements, useAdminSections } from "@/hooks/use-gold";
import { useAdminAnalyticsOverview } from "@/hooks/use-admin-insights";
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

/** The six karats the dashboard always shows, in market order. */
const DASHBOARD_KARATS = ["24K", "22K", "21K", "18K", "14K", "12K"];

/**
 * Formats a stored timestamp (`YYYY-MM-DD HH:MM:SS`, stored as UTC) for the
 * admin's own locale. Returns "—" rather than inventing a value when the
 * timestamp is missing or unparseable.
 */
function formatStamp(value: string | null | undefined, lang: string): string {
  if (!value) return "—";
  const iso = value.includes("T") ? value : `${value.replace(" ", "T")}Z`;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString(lang === "ar" ? "ar-EG" : "en-GB", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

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

  // Only requested when the admin may actually see analytics; the hook stays
  // mounted so hook order is stable, but `enabled` keeps it from firing a 403.
  const { data: overview } = useAdminAnalyticsOverview(canSeeAnalytics);

  const freshness = pricesData?.freshness;
  const refreshSeconds = Number(pricesData?.settings?.price_refresh_interval_seconds);
  const autoUpdateLabel = (() => {
    if (!freshness) return t("admin.dashboard.autoUpdateIdle");
    if (freshness.collectionRunning) return t("admin.dashboard.autoUpdateRunning");
    if (freshness.state === "unavailable") return t("admin.dashboard.autoUpdateStopped");
    if (freshness.state === "stale") return t("admin.dashboard.autoUpdateDelayed");
    if (Number.isFinite(refreshSeconds) && refreshSeconds > 0) {
      return t("admin.dashboard.autoUpdateEvery").replace("{seconds}", String(refreshSeconds));
    }
    return t("admin.dashboard.autoUpdateIdle");
  })();
  const autoUpdateDetail = freshness?.lastSuccessfulCollectionAt
    ? t("admin.dashboard.autoUpdateLast").replace(
        "{time}",
        formatStamp(freshness.lastSuccessfulCollectionAt, lang)
      )
    : freshness?.nextCollectionAt
      ? t("admin.dashboard.autoUpdateNext").replace(
          "{time}",
          formatStamp(freshness.nextCollectionAt, lang)
        )
      : "";
  const failures = freshness?.consecutiveFailures ?? 0;

  const pricesByKarat = new Map(
    (pricesData?.prices ?? []).map((price) => [price.karat, price])
  );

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

      {/* Live status sits above analytics: auto-update health, visitor and
          search figures, and the six real karat prices with their own stored
          timestamps. Everything here is read from the existing /api/prices and
          analytics overview responses — no per-visitor upstream call. */}
      <motion.div variants={item}>
        <Card size="sm" className="bg-card">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-[15px]">
              <Radio className="size-4 text-[var(--apple-blue)]" />
              {t("admin.dashboard.liveStatus")}
            </CardTitle>
            <p className="text-[12px] font-normal text-muted-foreground">
              {t("admin.dashboard.liveStatusNote")}
            </p>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-[16px] border border-border bg-[var(--apple-paper-frost)] p-3.5">
                <div className="flex items-center gap-2">
                  <Timer className="size-4 text-[var(--apple-blue)]" />
                  <p className="text-[12px] font-medium text-muted-foreground">
                    {t("admin.dashboard.autoUpdate")}
                  </p>
                </div>
                <p className="mt-2 flex items-center gap-1.5 text-[14px] font-semibold text-foreground">
                  <span
                    className={`size-1.5 shrink-0 rounded-full ${
                      freshness?.state === "fresh"
                        ? "bg-emerald-500"
                        : freshness?.state === "stale"
                          ? "bg-amber-500"
                          : freshness?.state === "unavailable"
                            ? "bg-destructive"
                            : "bg-muted-foreground/50"
                    }`}
                    aria-hidden="true"
                  />
                  {autoUpdateLabel}
                </p>
                {autoUpdateDetail && (
                  <p className="mt-1 truncate text-[11px] text-muted-foreground">{autoUpdateDetail}</p>
                )}
                {failures > 0 && (
                  <p className="mt-1 text-[11px] text-destructive">
                    {t("admin.dashboard.autoUpdateFailures").replace("{count}", String(failures))}
                  </p>
                )}
              </div>

              {canSeeAnalytics && overview && (
                <>
                  <div className="rounded-[16px] border border-border bg-[var(--apple-paper-frost)] p-3.5">
                    <div className="flex items-center gap-2">
                      <Radio className="size-4 text-[var(--apple-blue)]" />
                      <p className="text-[12px] font-medium text-muted-foreground">
                        {t("admin.dashboard.activeNow")}
                      </p>
                    </div>
                    <p className="mt-2 text-[18px] font-semibold tabular-nums text-foreground">
                      {overview.activeNow}
                    </p>
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      {t("admin.dashboard.activeNowNote")}
                    </p>
                  </div>

                  <div className="rounded-[16px] border border-border bg-[var(--apple-paper-frost)] p-3.5">
                    <div className="flex items-center gap-2">
                      <Users className="size-4 text-[var(--apple-blue)]" />
                      <p className="text-[12px] font-medium text-muted-foreground">
                        {t("admin.dashboard.visitors")}
                      </p>
                    </div>
                    <p className="mt-2 text-[18px] font-semibold tabular-nums text-foreground">
                      {overview.activeVisitors}
                    </p>
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      {t("admin.dashboard.visitorsNote")}
                    </p>
                  </div>

                  <div className="rounded-[16px] border border-border bg-[var(--apple-paper-frost)] p-3.5">
                    <div className="flex items-center gap-2">
                      <Search className="size-4 text-[var(--apple-blue)]" />
                      <p className="text-[12px] font-medium text-muted-foreground">
                        {t("admin.dashboard.searches")}
                      </p>
                    </div>
                    <p className="mt-2 text-[18px] font-semibold tabular-nums text-foreground">
                      {overview.searches.total}
                    </p>
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      {overview.hasData
                        ? t("admin.dashboard.searchesNote")
                        : t("admin.dashboard.noStatsYet")}
                    </p>
                  </div>
                </>
              )}
            </div>

            <div>
              <p className="mb-2 flex items-center gap-1.5 text-[12px] font-medium text-muted-foreground">
                <TrendingUp className="size-3.5" />
                {t("admin.dashboard.latestPrices")}
              </p>
              {DASHBOARD_KARATS.some((karat) => pricesByKarat.has(karat)) ? (
                <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                  {DASHBOARD_KARATS.map((karat) => {
                    const price = pricesByKarat.get(karat);
                    if (!price) return null;
                    return (
                      <div
                        key={karat}
                        className="flex items-center justify-between rounded-[16px] border border-border bg-[var(--apple-paper-frost)] px-3.5 py-3"
                      >
                        <div>
                          <p className="text-[13px] font-medium text-foreground">
                            {lang === "ar" ? price.name_ar : price.name_en}
                          </p>
                          <p className="text-[11px] text-muted-foreground">
                            {t("admin.dashboard.pricesUpdatedAt").replace(
                              "{time}",
                              formatStamp(price.updated_at, lang)
                            )}
                          </p>
                        </div>
                        <div className="text-end">
                          <p className="text-[13px] font-semibold tabular-nums text-foreground">
                            {price.buy_price.toLocaleString()}
                          </p>
                          <p className="text-[11px] text-muted-foreground">EGP</p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="rounded-[16px] border border-border bg-[var(--apple-paper-frost)] px-3.5 py-4 text-center text-[12px] text-muted-foreground">
                  {t("admin.dashboard.noStatsYet")}
                </p>
              )}
            </div>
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
    </motion.div>
  );
}
