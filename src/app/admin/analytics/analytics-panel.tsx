"use client";

import { useMemo, useState } from "react";
import { motion } from "framer-motion";
import {
  Users,
  Eye,
  Activity,
  Globe,
  BarChart3,
  ArrowUpRight,
  EyeOff,
  Search,
} from "lucide-react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
} from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  useAdminAnalyticsOverview,
  type AnalyticsRangeInput,
  type AnalyticsSeriesPoint,
} from "@/hooks/use-admin-insights";
import { useLanguage } from "@/contexts/language-context";
import { cn } from "@/lib/utils";

const RANGE_OPTIONS: Array<{ value: AnalyticsRangeInput["range"]; label: { ar: string; en: string } }> = [
  { value: "today", label: { ar: "اليوم", en: "Today" } },
  { value: "24h", label: { ar: "24 ساعة", en: "24h" } },
  { value: "7d", label: { ar: "7 أيام", en: "7d" } },
  { value: "30d", label: { ar: "30 يوم", en: "30d" } },
  { value: "custom", label: { ar: "مخصص", en: "Custom" } },
];

const PERIODS = [
  { key: "today", label: { ar: "اليوم", en: "Today" } },
  { key: "24h", label: { ar: "24 ساعة", en: "24h" } },
  { key: "7d", label: { ar: "7 أيام", en: "7d" } },
  { key: "30d", label: { ar: "30 يوم", en: "30d" } },
];

const CHART_COLORS = {
  pageViews: "#0071e3",
  visitors: "#34c759",
  paths: "#0071e3",
  pie: ["#0071e3", "#34c759", "#ff9500", "#af52de", "#ff3b30", "#5ac8fa", "#ffcc00", "#8e8e93"],
};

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

const fmt = (value: number) => Number(value ?? 0).toLocaleString("en-US");

/**
 * Chart axis label. Day buckets are shown as their stored UTC date, hour
 * buckets as `HH:00` — every timestamp the API returns is UTC, and the panel
 * says so in the footnote instead of silently mixing offsets.
 */
function bucketLabel(t: string, bucket: "hour" | "day"): string {
  if (bucket === "day") return t.slice(5, 10); // MM-DD keeps the axis compact
  return `${t.slice(11, 16)}`;
}

/** Exact values only — never rounded, never abbreviated. */
function TrafficTooltip({
  active,
  payload,
  label,
  lang,
}: {
  active?: boolean;
  payload?: Array<{ name?: string; value?: number | string; color?: string }>;
  label?: string;
  lang: "ar" | "en";
}) {
  if (!active || !payload || payload.length === 0) return null;
  // `label` is the bucket key already formatted by bucketLabel (MM-DD or HH:MM).
  const title = String(label ?? "");
  return (
    <div className="rounded-lg border border-border bg-card px-3 py-2 shadow-md">
      <p className="mb-1 text-[11px] font-semibold text-muted-foreground">{title} UTC</p>
      {payload.map((entry) => (
        <p key={entry.name} className="flex items-center gap-2 text-xs text-foreground">
          <span
            className="size-2 shrink-0 rounded-full"
            style={{ backgroundColor: entry.color }}
            aria-hidden="true"
          />
          <span>{entry.name}</span>
          <span className="ms-auto font-mono font-semibold">{fmt(Number(entry.value))}</span>
        </p>
      ))}
      <p className="mt-1 text-[10px] text-muted-foreground">
        {lang === "ar" ? "قيمة دقيقة" : "Exact value"}
      </p>
    </div>
  );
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
              {fmt(value)}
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
                    {fmt(row.c)} · {pct}%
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

/** Empty card body shared by every chart when the range holds no events. */
function ChartEmpty({ label }: { label: string }) {
  return (
    <div className="flex h-[240px] items-center justify-center">
      <p className="text-center text-xs text-muted-foreground">{label}</p>
    </div>
  );
}

function defaultCustomFrom(): string {
  const d = new Date(Date.now() - 7 * 86_400_000);
  return d.toISOString().slice(0, 10);
}

/**
 * The admin analytics section, shared by `/admin` (dashboard) and
 * `/admin/analytics` so there is exactly one implementation of these figures.
 * Renders no heading of its own: each host supplies its own.
 */
export default function AdminAnalyticsPanel() {
  const { lang } = useLanguage();
  const isAr = lang === "ar";

  const [range, setRange] = useState<AnalyticsRangeInput["range"]>("7d");
  const [customFrom, setCustomFrom] = useState(defaultCustomFrom);
  const [customTo, setCustomTo] = useState(() => new Date().toISOString().slice(0, 10));

  const rangeInput = useMemo<AnalyticsRangeInput>(
    () => (range === "custom" ? { range, from: customFrom, to: customTo } : { range }),
    [range, customFrom, customTo]
  );

  const { data, isLoading, isError, error } = useAdminAnalyticsOverview(true, rangeInput);

  const empty = isAr ? "لا توجد بيانات مسجلة في هذه الفترة." : "No recorded data in this range.";
  // Memoised so the `?? []` fallback cannot re-create the array (and re-run
  // the chartData memo below) on every render.
  const series = useMemo(() => data?.series ?? [], [data?.series]);
  const hasSeries = series.some((p) => p.pageViews > 0 || p.visitors > 0 || p.events > 0);
  const bucket = data?.range?.bucket ?? "day";

  // Chart rows carry raw UTC bucket keys; the tooltip formats them.
  const chartData = useMemo(
    () =>
      series.map((point: AnalyticsSeriesPoint) => ({
        key: point.t,
        label: bucketLabel(point.t, bucket),
        pageViews: point.pageViews,
        visitors: point.visitors,
        events: point.events,
      })),
    [series, bucket]
  );

  const pathsData = useMemo(
    () =>
      (data?.topPaths ?? []).map((row) => ({
        path: row.path || "/",
        c: row.c,
      })),
    [data?.topPaths]
  );

  // Highest bar value; the axis domain is pinned to it so small counts are
  // not stretched across an inflated scale.
  const pathsMax = useMemo(
    () => Math.max(1, ...pathsData.map((row) => row.c)),
    [pathsData]
  );

  const devicesData = useMemo(
    () =>
      (data?.devices ?? [])
        .filter((row) => row.g !== "bot")
        .map((row) => ({ name: labelFor(row.g, lang), value: row.c })),
    [data?.devices, lang]
  );

  if (isError) {
    return (
      <Card className="bg-card border-destructive/40">
        <CardContent className="space-y-1 py-8 text-center text-sm text-destructive">
          <p>{isAr ? "تعذر تحميل التحليلات." : "Failed to load analytics."}</p>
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
          <p className="text-sm font-medium text-foreground">
            {isAr ? "لا توجد بيانات مسجلة بعد." : "No recorded data yet."}
          </p>
          <p className="max-w-md text-xs text-muted-foreground">
            {isAr
              ? "تبدأ الأرقام بالتسجيل تلقائيًا بعد زيارات الموقع. لا يوجد خطأ في النظام."
              : "Figures start recording automatically once the site is visited. Nothing is broken."}
          </p>
        </CardContent>
      </Card>
    );
  }

  const totals = data?.totals ?? { events: 0, pageViews: 0, sessions: 0, visitors: 0 };
  const rangeTitle =
    RANGE_OPTIONS.find((r) => r.value === range)?.label[lang] ?? RANGE_OPTIONS[2].label[lang];

  return (
    <div className="space-y-6">
      {/* Range selector: one control drives every figure, chart and list below. */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap gap-1 rounded-[10px] border border-border bg-muted/40 p-1">
          {RANGE_OPTIONS.map((option) => (
            <Button
              key={option.value}
              size="sm"
              variant={range === option.value ? "default" : "ghost"}
              className={cn(
                "h-7 px-2.5 text-xs",
                range === option.value &&
                  "bg-[var(--apple-pricing-blue)] text-white hover:bg-[color-mix(in_srgb,var(--apple-pricing-blue)_88%,black)]"
              )}
              onClick={() => setRange(option.value)}
            >
              {option.label[lang]}
            </Button>
          ))}
        </div>
        {range === "custom" && (
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <input
              type="date"
              value={customFrom}
              max={customTo}
              onChange={(e) => setCustomFrom(e.target.value)}
              className="h-8 rounded-lg border border-input bg-transparent px-2 text-xs text-foreground outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50 dark:bg-input/30"
              aria-label={isAr ? "من تاريخ" : "From date"}
            />
            <span aria-hidden>–</span>
            <input
              type="date"
              value={customTo}
              min={customFrom}
              onChange={(e) => setCustomTo(e.target.value)}
              className="h-8 rounded-lg border border-input bg-transparent px-2 text-xs text-foreground outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50 dark:bg-input/30"
              aria-label={isAr ? "إلى تاريخ" : "To date"}
            />
          </div>
        )}
        {data?.range && (
          <span className="font-mono text-[11px] text-muted-foreground">
            {data.range.from} → {data.range.to} UTC
          </span>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <StatCard
          label={isAr ? "زوار الآن (5 دقائق)" : "Active now (5 min)"}
          value={data?.activeNow ?? 0}
          icon={Activity}
          color="#22C55E"
          delay={0}
        />
        <StatCard
          label={isAr ? "زوار فريدون" : "Unique visitors"}
          value={totals.visitors}
          icon={Globe}
          color="#34c759"
          delay={0.05}
        />
        <StatCard
          label={isAr ? "مشاهدات الصفحة" : "Page views"}
          value={totals.pageViews}
          icon={Eye}
          color="#3B82F6"
          delay={0.1}
        />
        <StatCard
          label={isAr ? "جلسات" : "Sessions"}
          value={totals.sessions}
          icon={Users}
          color="#8B5CF6"
          delay={0.15}
        />
        <StatCard
          label={isAr ? "عمليات البحث" : "Searches"}
          value={data?.searches.total ?? 0}
          icon={Search}
          color="#FF9500"
          delay={0.2}
        />
        <StatCard
          label={isAr ? "أحداث" : "Events"}
          value={totals.events}
          icon={BarChart3}
          color="#0071e3"
          delay={0.25}
        />
      </div>

      {/* Traffic over the selected range: exact per-bucket values in the
          tooltip, no smoothing that could hide a spike. Every chart container
          sets `direction: ltr` on its SVG only: under RTL, SVG text anchoring
          flips and axis labels are drawn *into* the plot area (overlapping the
          bars). The tooltip HTML keeps the page direction. */}
      <Card className="bg-card border-border">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-semibold">
            {isAr ? `الزيارات والمشاهدات — ${rangeTitle}` : `Traffic — ${rangeTitle}`}
          </CardTitle>
        </CardHeader>
        <CardContent className="text-border">
          {!hasSeries ? (
            <ChartEmpty label={empty} />
          ) : (
            <div className="h-[260px] w-full [&_svg]:[direction:ltr]">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                  <defs>
                    <linearGradient id="pvFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={CHART_COLORS.pageViews} stopOpacity={0.35} />
                      <stop offset="95%" stopColor={CHART_COLORS.pageViews} stopOpacity={0.02} />
                    </linearGradient>
                    <linearGradient id="visFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={CHART_COLORS.visitors} stopOpacity={0.3} />
                      <stop offset="95%" stopColor={CHART_COLORS.visitors} stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="currentColor" strokeOpacity={0.3} strokeDasharray="3 3" />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: "currentColor", fontSize: 11 }}
                    tickLine={false}
                    axisLine={false}
                    minTickGap={24}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fill: "currentColor", fontSize: 11 }}
                    tickLine={false}
                    axisLine={false}
                    width={44}
                  />
                  <Tooltip
                    cursor={{ stroke: "currentColor", strokeOpacity: 0.3 }}
                    content={<TrafficTooltip lang={lang} />}
                  />
                  <Area
                    type="monotone"
                    dataKey="pageViews"
                    name={isAr ? "مشاهدات" : "Page views"}
                    stroke={CHART_COLORS.pageViews}
                    strokeWidth={2}
                    fill="url(#pvFill)"
                    dot={false}
                    activeDot={{ r: 4 }}
                  />
                  <Area
                    type="monotone"
                    dataKey="visitors"
                    name={isAr ? "زوار" : "Visitors"}
                    stroke={CHART_COLORS.visitors}
                    strokeWidth={2}
                    fill="url(#visFill)"
                    dot={false}
                    activeDot={{ r: 4 }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
          <p className="mt-2 text-[11px] text-muted-foreground">
            {isAr
              ? "كل القيم بالتوقيت UTC كما تُخزَّن في قاعدة البيانات، والقيم في التلميحات بالضبط دون تقريب."
              : "All timestamps are UTC exactly as stored; tooltip values are exact, never rounded."}
          </p>
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Top paths as a real bar chart, sorted by count. */}
        <Card className="bg-card border-border">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold">
              {isAr ? "أكثر المسارات زيارة" : "Top paths"}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-border">
            {pathsData.length === 0 ? (
              <ChartEmpty label={empty} />
            ) : (
            <div className="h-[260px] w-full [&_svg]:[direction:ltr]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={pathsData}
                    layout="vertical"
                    margin={{ top: 4, right: 16, left: 0, bottom: 4 }}
                  >
                    <CartesianGrid stroke="currentColor" strokeOpacity={0.3} strokeDasharray="3 3" horizontal={false} />
                    <XAxis
                      type="number"
                      allowDecimals={false}
                      // Explicit integer domain: with only `allowDecimals`
                      // recharts rounds the tick step up to whole numbers and
                      // inflates a max of 1 to 4, which shrinks every bar to a
                      // quarter of the plot. The domain is pinned to the real
                      // maximum instead (never below 1, so an all-zero range
                      // still renders an axis).
                      domain={[0, pathsMax]}
                      tickCount={Math.min(pathsMax + 1, 5)}
                      tick={{ fill: "currentColor", fontSize: 11 }}
                      tickLine={false}
                      axisLine={false}
                    />
                    <YAxis
                      type="category"
                      dataKey="path"
                      tick={{ fill: "currentColor", fontSize: 11 }}
                      tickLine={false}
                      axisLine={false}
                      width={110}
                    />
                    <Tooltip
                      cursor={{ fill: "currentColor", fillOpacity: 0.08 }}
                      content={<PathsTooltip lang={lang} />}
                    />
                    <Bar dataKey="c" name={isAr ? "مشاهدات" : "Page views"} fill={CHART_COLORS.paths} radius={[0, 6, 6, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Devices as a donut with exact counts and shares. */}
        <Card className="bg-card border-border">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold">{isAr ? "الأجهزة" : "Devices"}</CardTitle>
          </CardHeader>
          <CardContent className="text-border">
            {devicesData.length === 0 ? (
              <ChartEmpty label={empty} />
            ) : (
              <div className="flex h-[260px] w-full items-center gap-4">
                <div className="h-full w-2/3 [&_svg]:[direction:ltr]">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={devicesData}
                        dataKey="value"
                        nameKey="name"
                        innerRadius="55%"
                        outerRadius="85%"
                        paddingAngle={2}
                      >
                        {devicesData.map((_, index) => (
                          <Cell
                            key={index}
                            fill={CHART_COLORS.pie[index % CHART_COLORS.pie.length]}
                          />
                        ))}
                      </Pie>
                      <Tooltip content={<DeviceTooltip lang={lang} total={devicesData.reduce((s, d) => s + d.value, 0)} />} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <ul className="w-1/3 space-y-1.5 text-xs">
                  {devicesData.map((row, index) => (
                    <li key={row.name} className="flex items-center gap-2">
                      <span
                        className="size-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: CHART_COLORS.pie[index % CHART_COLORS.pie.length] }}
                        aria-hidden="true"
                      />
                      <span className="truncate text-foreground">{row.name}</span>
                      <span className="ms-auto font-mono text-muted-foreground">{fmt(row.value)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </CardContent>
        </Card>

        <BreakdownList
          title={`${isAr ? "مصادر الزيارات" : "Traffic sources"} · ${rangeTitle}`}
          rows={data?.topSources ?? []}
          emptyLabel={empty}
          lang={lang}
        />
        <BreakdownList
          title={`${isAr ? "الأدوات المستخدمة" : "Tools used"} · ${rangeTitle}`}
          rows={data?.topTools ?? []}
          emptyLabel={empty}
          lang={lang}
        />
        <BreakdownList
          title={`${isAr ? "الحاسبات والرسوم" : "Calculators & charts"} · ${rangeTitle}`}
          rows={data?.toolUsage ?? []}
          emptyLabel={empty}
          lang={lang}
        />
        <BreakdownList
          title={`${isAr ? "أكثر عمليات البحث" : "Top searches"} · ${rangeTitle}`}
          rows={data?.topSearches ?? []}
          emptyLabel={empty}
          lang={lang}
        />
        <BreakdownList
          title={`${isAr ? "أكثر المقالات فتحًا" : "Most read articles"} · ${rangeTitle}`}
          rows={data?.topArticles ?? []}
          emptyLabel={empty}
          lang={lang}
        />
        <BreakdownList
          title={`${isAr ? "المتصفحات" : "Browsers"} · ${rangeTitle}`}
          rows={data?.browsers ?? []}
          emptyLabel={empty}
          lang={lang}
        />
        <BreakdownList
          title={`${isAr ? "أنظمة التشغيل" : "Operating systems"} · ${rangeTitle}`}
          rows={data?.os ?? []}
          emptyLabel={empty}
          lang={lang}
        />
      </div>

      <Card className="bg-card border-border">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-semibold">
            {isAr ? "ملخص الفترات الثابتة" : "Fixed period summary"}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border">
                  <th className="px-3 py-2 text-start text-xs font-medium text-muted-foreground">
                    {isAr ? "الفترة" : "Period"}
                  </th>
                  <th className="px-3 py-2 text-start text-xs font-medium text-muted-foreground">
                    {isAr ? "مشاهدات" : "Page views"}
                  </th>
                  <th className="px-3 py-2 text-start text-xs font-medium text-muted-foreground">
                    {isAr ? "جلسات" : "Sessions"}
                  </th>
                  <th className="px-3 py-2 text-start text-xs font-medium text-muted-foreground">
                    {isAr ? "زوار" : "Visitors"}
                  </th>
                  <th className="px-3 py-2 text-start text-xs font-medium text-muted-foreground">
                    {isAr ? "أحداث" : "Events"}
                  </th>
                </tr>
              </thead>
              <tbody>
                {PERIODS.map((p) => {
                  const row = data?.overviewByPeriod?.[p.key];
                  return (
                    <tr key={p.key} className="border-b border-border last:border-0">
                      <td className="px-3 py-2 font-medium text-foreground">
                        {p.label[lang]}
                      </td>
                      <td className="px-3 py-2 font-mono text-foreground">{fmt(row?.pageViews ?? 0)}</td>
                      <td className="px-3 py-2 font-mono text-foreground">{fmt(row?.sessions ?? 0)}</td>
                      <td className="px-3 py-2 font-mono text-foreground">{fmt(row?.visitors ?? 0)}</td>
                      <td className="px-3 py-2 font-mono text-foreground">{fmt(row?.events ?? 0)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-[11px] text-muted-foreground">
            {isAr
              ? "فترات ثابتة للمقارنة السريعة، محسوبة بتوقيت UTC بغض النظر عن النطاق المختار أعلاه."
              : "Fixed comparison windows in UTC, independent of the range selected above."}
          </p>
        </CardContent>
      </Card>

      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <ArrowUpRight className="size-3" />
        {isAr
          ? "تُحدَّث الأرقام تلقائيًا كل دقيقة من أحداث التتبع الحقيقية، والروبوتات وصفحات الإدارة مستبعدة."
          : "Figures refresh every minute from real tracked events; bots and admin pages are excluded."}
      </p>
      <p className="text-xs text-muted-foreground">
        {isAr
          ? `الزوار الفريدون محسوبون من معرّف جهاز مجهول، وليس من حسابات مسجلة. الموقع لا يطلب تسجيل دخول للزوار، لذلك لا يوجد رقم "مستخدمين مسجلين" لعرضه. عمليات البحث: ${fmt(
              data?.searches.total ?? 0
            )}، منها ${fmt(data?.searches.withoutResults ?? 0)} بدون نتائج.`
          : `Unique visitors are counted from an anonymous device id, not from accounts: the site has no visitor sign-up, so there is no "registered users" figure to show. Searches: ${fmt(
              data?.searches.total ?? 0
            )}, of which ${fmt(data?.searches.withoutResults ?? 0)} returned nothing.`}
      </p>
    </div>
  );
}

/** Exact count for a top-paths bar. */
function PathsTooltip({
  active,
  payload,
  lang,
}: {
  active?: boolean;
  payload?: Array<{ payload?: { path?: string; c?: number }; value?: number }>;
  lang: "ar" | "en";
}) {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0]?.payload ?? {};
  return (
    <div className="rounded-lg border border-border bg-card px-3 py-2 shadow-md">
      <p className="max-w-[260px] truncate font-mono text-[11px] text-muted-foreground">
        {row.path || "/"}
      </p>
      <p className="text-xs font-semibold text-foreground">
        {fmt(row.c ?? 0)} {lang === "ar" ? "مشاهدة" : "views"}
      </p>
    </div>
  );
}

/** Exact count and share for a device slice. */
function DeviceTooltip({
  active,
  payload,
  lang,
  total,
}: {
  active?: boolean;
  payload?: Array<{ name?: string; value?: number }>;
  lang: "ar" | "en";
  total: number;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0] ?? {};
  const value = Number(row.value ?? 0);
  const pct = total > 0 ? Math.round((value / total) * 100) : 0;
  return (
    <div className="rounded-lg border border-border bg-card px-3 py-2 shadow-md">
      <p className="text-xs font-medium text-foreground">{row.name}</p>
      <p className="font-mono text-xs text-muted-foreground">
        {fmt(value)} · {pct}%
      </p>
      <p className="text-[10px] text-muted-foreground">
        {lang === "ar" ? "قيمة دقيقة" : "Exact value"}
      </p>
    </div>
  );
}
