"use client";

import { motion } from "framer-motion";
import {
  Users,
  Eye,
  Activity,
  Globe,
  BarChart3,
  ArrowUpRight,
  EyeOff,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAdminAnalyticsOverview } from "@/hooks/use-admin-insights";
import { useLanguage } from "@/contexts/language-context";

const PERIODS = [
  { key: "today", label: { ar: "اليوم", en: "Today" } },
  { key: "24h", label: { ar: "24 ساعة", en: "24h" } },
  { key: "7d", label: { ar: "7 أيام", en: "7d" } },
  { key: "30d", label: { ar: "30 يوم", en: "30d" } },
];

/** Human labels for the values recorded by the tracking endpoint. */
const LABEL: Record<string, { ar: string; en: string }> = {
  direct: { ar: "مباشر", en: "Direct" },
  google: { ar: "جوجل", en: "Google" },
  bing: { ar: "بينج", en: "Bing" },
  facebook: { ar: "فيسبوك", en: "Facebook" },
  telegram: { ar: "تيليجرام", en: "Telegram" },
  whatsapp: { ar: "واتساب", en: "WhatsApp" },
  instagram: { ar: "إنستجرام", en: "Instagram" },
  internal: { ar: "داخل الموقع", en: "Internal" },
  other: { ar: "أخرى", en: "Other" },
  unknown: { ar: "غير معروف", en: "Unknown" },
  mobile: { ar: "موبايل", en: "Mobile" },
  tablet: { ar: "تابلت", en: "Tablet" },
  desktop: { ar: "كمبيوتر", en: "Desktop" },
  bot: { ar: "روبوت", en: "Bot" },
  windows: { ar: "ويندوز", en: "Windows" },
  android: { ar: "أندرويد", en: "Android" },
  ios: { ar: "آي أو إس", en: "iOS" },
  macos: { ar: "ماك", en: "macOS" },
  linux: { ar: "لينكس", en: "Linux" },
  chromeos: { ar: "كروم أو إس", en: "ChromeOS" },
  chrome: { ar: "كروم", en: "Chrome" },
  safari: { ar: "سفاري", en: "Safari" },
  edge: { ar: "إيدج", en: "Edge" },
  firefox: { ar: "فايرفوكس", en: "Firefox" },
  opera: { ar: "أوبيرا", en: "Opera" },
  samsung: { ar: "سامسونج", en: "Samsung Internet" },
  gold: { ar: "حاسبة الذهب", en: "Gold calculator" },
  manufacturing: { ar: "حاسبة التصنيع", en: "Manufacturing calculator" },
  used: { ar: "حاسبة الذهب المستعمل", en: "Used gold calculator" },
  investment: { ar: "حاسبة الاستثمار", en: "Investment calculator" },
  weight: { ar: "محوّل الأوزان", en: "Weight converter" },
  charts: { ar: "الرسوم البيانية", en: "Charts" },
};

function labelFor(key: string, lang: "ar" | "en"): string {
  const known = LABEL[key.toLowerCase()];
  if (known) return lang === "ar" ? known.ar : known.en;
  return key || (lang === "ar" ? "غير معروف" : "Unknown");
}

function StatCard({
  label,
  value,
  icon: Icon,
  color,
  delay,
}: {
  label: string;
  value: number;
  icon: typeof Eye;
  color: string;
  delay: number;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay, duration: 0.4 }}
    >
      <Card className="bg-card overflow-hidden border-border transition-all hover:border-border">
        <CardContent className="flex items-start justify-between p-4">
          <div className="space-y-1">
            <p className="text-xs font-medium text-muted-foreground">{label}</p>
            <p className="font-mono text-[28px] leading-[1.1] font-semibold tracking-[-0.02em] text-foreground">
              {value.toLocaleString("en-US")}
            </p>
          </div>
          <div
            className="flex size-9 shrink-0 items-center justify-center rounded-full"
            style={{ backgroundColor: `${color}1f` }}
          >
            <Icon className="size-4" style={{ color }} />
          </div>
        </CardContent>
      </Card>
    </motion.div>
  );
}

function BreakdownList({
  title,
  rows,
  emptyLabel,
  lang,
}: {
  title: string;
  rows: { g: string; c: number }[];
  emptyLabel: string;
  lang: "ar" | "en";
}) {
  const total = rows.reduce((sum, r) => sum + r.c, 0);

  return (
    <Card className="bg-card border-border">
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-semibold">{title}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2.5">
        {rows.length === 0 || total === 0 ? (
          <p className="py-4 text-center text-xs text-muted-foreground">{emptyLabel}</p>
        ) : (
          rows.map((row) => {
            const pct = Math.round((row.c / total) * 100);
            return (
              <div key={row.g} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="truncate font-medium text-foreground">
                    {labelFor(row.g, lang)}
                  </span>
                  <span className="shrink-0 font-mono text-muted-foreground">
                    {row.c.toLocaleString("en-US")} · {pct}%
                  </span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-[var(--apple-pricing-blue)] transition-all"
                    style={{ width: `${Math.max(pct, 2)}%` }}
                  />
                </div>
              </div>
            );
          })
        )}
      </CardContent>
    </Card>
  );
}

/**
 * The admin analytics section, shared by `/admin` (dashboard) and
 * `/admin/analytics` so there is exactly one implementation of these figures.
 * Renders no heading of its own: each host supplies its own.
 */
export default function AdminAnalyticsPanel() {
  const { lang } = useLanguage();
  const { data, isLoading, isError, error } = useAdminAnalyticsOverview();

  const period = data?.overviewByPeriod?.["7d"];
  const empty = lang === "ar" ? "لا توجد بيانات مسجلة بعد." : "No recorded data yet.";

  if (isError) {
    return (
      <Card className="bg-card border-destructive/40">
        <CardContent className="space-y-1 py-8 text-center text-sm text-destructive">
          <p>{lang === "ar" ? "تعذر تحميل التحليلات." : "Failed to load analytics."}</p>
          <p className="text-xs text-muted-foreground">
            {(error as { response?: { data?: { code?: string } } } | null)?.response?.data?.code ??
              "analytics_unavailable"}
          </p>
        </CardContent>
      </Card>
    );
  }

  if (isLoading && !data) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <div className="size-8 animate-spin rounded-full border-2 border-border border-t-[var(--apple-pricing-blue)]" />
      </div>
    );
  }

  // A brand-new database has no events yet. That is an empty state, not a
  // failure, so say so instead of showing an error card.
  if (data && data.hasData === false) {
    return (
      <Card className="bg-card border-border">
        <CardContent className="flex flex-col items-center gap-2 py-12 text-center">
          <EyeOff className="size-6 text-muted-foreground" />
          <p className="text-sm font-medium text-foreground">{empty}</p>
          <p className="max-w-md text-xs text-muted-foreground">
            {lang === "ar"
              ? "تبدأ الأرقام بالتسجيل تلقائيًا بعد زيارات الموقع. لا يوجد خطأ في النظام."
              : "Figures start recording automatically once the site is visited. Nothing is broken."}
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <StatCard
          label={lang === "ar" ? "زوار الآن" : "Active now"}
          value={data?.activeNow ?? 0}
          icon={Activity}
          color="#22C55E"
          delay={0}
        />
        <StatCard
          label={lang === "ar" ? "زوار (آخر 30 دقيقة)" : "Visitors (30 min)"}
          value={data?.activeVisitors ?? 0}
          icon={Globe}
          color="#0EA5E9"
          delay={0.05}
        />
        <StatCard
          label={lang === "ar" ? "مشاهدات (7 أيام)" : "Page views (7d)"}
          value={period?.pageViews ?? 0}
          icon={Eye}
          color="#3B82F6"
          delay={0.1}
        />
        <StatCard
          label={lang === "ar" ? "جلسات (7 أيام)" : "Sessions (7d)"}
          value={period?.sessions ?? 0}
          icon={Users}
          color="#8B5CF6"
          delay={0.15}
        />
        <StatCard
          label={lang === "ar" ? "زوار فريدون (7 أيام)" : "Visitors (7d)"}
          value={period?.visitors ?? 0}
          icon={Globe}
          color="#34c759"
          delay={0.2}
        />
        <StatCard
          label={lang === "ar" ? "أحداث (7 أيام)" : "Events (7d)"}
          value={period?.events ?? 0}
          icon={BarChart3}
          color="#0071e3"
          delay={0.25}
        />
      </div>

      <Card className="bg-card border-border">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-semibold">
            {lang === "ar" ? "ملخص حسب الفترة" : "Period summary"}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border">
                  <th className="px-3 py-2 text-start text-xs font-medium text-muted-foreground">
                    {lang === "ar" ? "الفترة" : "Period"}
                  </th>
                  <th className="px-3 py-2 text-start text-xs font-medium text-muted-foreground">
                    {lang === "ar" ? "مشاهدات" : "Page views"}
                  </th>
                  <th className="px-3 py-2 text-start text-xs font-medium text-muted-foreground">
                    {lang === "ar" ? "جلسات" : "Sessions"}
                  </th>
                  <th className="px-3 py-2 text-start text-xs font-medium text-muted-foreground">
                    {lang === "ar" ? "زوار" : "Visitors"}
                  </th>
                  <th className="px-3 py-2 text-start text-xs font-medium text-muted-foreground">
                    {lang === "ar" ? "أحداث" : "Events"}
                  </th>
                </tr>
              </thead>
              <tbody>
                {PERIODS.map((p) => {
                  const row = data?.overviewByPeriod?.[p.key];
                  return (
                    <tr key={p.key} className="border-b border-border last:border-0">
                      <td className="px-3 py-2 font-medium text-foreground">
                        {lang === "ar" ? p.label.ar : p.label.en}
                      </td>
                      <td className="px-3 py-2 font-mono text-foreground">
                        {(row?.pageViews ?? 0).toLocaleString("en-US")}
                      </td>
                      <td className="px-3 py-2 font-mono text-foreground">
                        {(row?.sessions ?? 0).toLocaleString("en-US")}
                      </td>
                      <td className="px-3 py-2 font-mono text-foreground">
                        {(row?.visitors ?? 0).toLocaleString("en-US")}
                      </td>
                      <td className="px-3 py-2 font-mono text-foreground">
                        {(row?.events ?? 0).toLocaleString("en-US")}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="bg-card border-border">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold">
              {lang === "ar" ? "أكثر المسارات زيارة" : "Top paths (7d)"}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {(data?.topPaths ?? []).length === 0 ? (
              <p className="py-4 text-center text-xs text-muted-foreground">{empty}</p>
            ) : (
              data!.topPaths.map((row) => (
                <div key={row.path} className="flex items-center justify-between gap-2 text-xs">
                  <span className="truncate font-mono text-foreground">{row.path || "/"}</span>
                  <span className="shrink-0 font-mono text-muted-foreground">
                    {row.c.toLocaleString("en-US")}
                  </span>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <BreakdownList
          title={lang === "ar" ? "مصادر الزيارات" : "Traffic sources (7d)"}
          rows={data?.topSources ?? []}
          emptyLabel={empty}
          lang={lang}
        />
        <BreakdownList
          title={lang === "ar" ? "الأدوات المستخدمة" : "Tools used (7d)"}
          rows={data?.topTools ?? []}
          emptyLabel={empty}
          lang={lang}
        />
        <BreakdownList
          title={lang === "ar" ? "الحاسبات والرسوم (30 يوم)" : "Calculators & charts (30d)"}
          rows={data?.toolUsage ?? []}
          emptyLabel={empty}
          lang={lang}
        />
        <BreakdownList
          title={lang === "ar" ? "أكثر عمليات البحث (30 يوم)" : "Top searches (30d)"}
          rows={data?.topSearches ?? []}
          emptyLabel={empty}
          lang={lang}
        />
        <BreakdownList
          title={lang === "ar" ? "أكثر المقالات فتحًا (30 يوم)" : "Most read articles (30d)"}
          rows={data?.topArticles ?? []}
          emptyLabel={empty}
          lang={lang}
        />
        <BreakdownList
          title={lang === "ar" ? "الأجهزة" : "Devices (7d)"}
          rows={data?.devices ?? []}
          emptyLabel={empty}
          lang={lang}
        />
        <BreakdownList
          title={lang === "ar" ? "المتصفحات" : "Browsers (7d)"}
          rows={data?.browsers ?? []}
          emptyLabel={empty}
          lang={lang}
        />
        <BreakdownList
          title={lang === "ar" ? "أنظمة التشغيل" : "Operating systems (7d)"}
          rows={data?.os ?? []}
          emptyLabel={empty}
          lang={lang}
        />
      </div>

      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <ArrowUpRight className="size-3" />
        {lang === "ar"
          ? "يتم تحديث الأرقام تلقائيًا كل دقيقة من أحداث التتبع الحقيقية."
          : "Figures refresh automatically every minute from real tracked events."}
      </p>
      <p className="text-xs text-muted-foreground">
        {lang === "ar"
          ? `الزوار الفريدون محسوبون من معرّف جهاز مجهول، وليس من حسابات مسجلة. الموقع لا يطلب تسجيل دخول للزوار، لذلك لا يوجد رقم "مستخدمين مسجلين" لعرضه. عمليات البحث: ${
              data?.searches.total ?? 0
            }، منها ${data?.searches.withoutResults ?? 0} بدون نتائج.`
          : `Unique visitors are counted from an anonymous device id, not from accounts: the site has no visitor sign-up, so there is no "registered users" figure to show. Searches: ${
              data?.searches.total ?? 0
            }, of which ${data?.searches.withoutResults ?? 0} returned nothing.`}
      </p>
    </div>
  );
}