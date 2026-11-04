"use client";

import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUpRight,
  CalendarDays,
  Coins,
  RefreshCw,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import PriceHistoryChart from "@/components/charts/price-history-chart";
import { SaveItemButton } from "@/components/account/SaveItemButton";
import { SharePriceImage } from "@/components/share/share-price-image";
import { useLanguage } from "@/contexts/language-context";
import { useNow } from "@/hooks/use-hydration";
import { parseTimestamp } from "@/lib/daily-report-core";
import { directionTextClass, signedNumber, type PriceMovementDirection } from "@/lib/price-direction";
import {
  itemReportFreshness,
  persistentItemReportPath,
  type ItemReportFreshness,
  type PersistentItemReport,
} from "@/lib/persistent-report-core";
import type { CompareItem } from "@/lib/compare";
import { cn } from "@/lib/utils";

const TIMEZONE = "Africa/Cairo";

function formatNumber(value: number | null | undefined, locale: string, digits = 2): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return value.toLocaleString(locale, {
    maximumFractionDigits: digits,
    minimumFractionDigits: 0,
  });
}

function formatDateTime(iso: string | null, locale: string): string {
  if (!iso) return "—";
  const time = parseTimestamp(iso);
  if (time === null) return "—";
  return new Intl.DateTimeFormat(locale, {
    timeZone: TIMEZONE,
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(time));
}

function formatDate(iso: string | null, locale: string): string {
  if (!iso) return "—";
  const time = parseTimestamp(iso);
  if (time === null) return "—";
  return new Intl.DateTimeFormat(locale, {
    timeZone: TIMEZONE,
    dateStyle: "medium",
  }).format(new Date(time));
}

function freshLabel(freshness: ItemReportFreshness, isAr: boolean): string {
  switch (freshness) {
    case "live":
      return isAr ? "تحديث حديث" : "Fresh update";
    case "recent":
      return isAr ? "تحديث اليوم" : "Updated today";
    case "stale":
      return isAr ? "تحديث قديم" : "Stale update";
    case "unavailable":
      return isAr ? "لا توجد قراءة" : "No reading";
    default:
      return isAr ? "وقت التحديث غير معروف" : "Update time unknown";
  }
}

function freshTone(freshness: ItemReportFreshness): string {
  if (freshness === "live") return "border-emerald-500/30 bg-emerald-500/10 text-emerald-400";
  if (freshness === "recent") return "border-[var(--apple-blue)]/30 bg-secondary text-[var(--apple-blue)]";
  if (freshness === "stale") return "border-amber-500/30 bg-amber-500/10 text-amber-400";
  return "border-border bg-muted/30 text-muted-foreground";
}

/**
 * Persistent report for one supported item.
 *
 * The URL is stable: `/news/gold/[karat]` or `/news/currency/[code]`. Every
 * figure comes from the stored report payload, which is rebuilt in place when a
 * new valid reading is recorded. A supported item without data renders an
 * explicit unavailable state instead of an invented price or a broken page.
 */
export function PersistentItemReportView({ report }: { report: PersistentItemReport }) {
  const { lang } = useLanguage();
  const isAr = lang === "ar";
  const locale = isAr ? "ar-EG" : "en-GB";
  const name = isAr ? report.name_ar : report.name_en;
  const unit = isAr ? report.unit_ar : report.unit_en;
  const isCurrency = report.kind === "currency";
  const unitSuffix = isCurrency
    ? `${isAr ? "ج.م" : "EGP"} / ${isAr ? "وحدة" : "unit"}`
    : `${isAr ? "ج.م" : "EGP"} / ${unit}`;

  const now = useNow(60_000);
  const freshness = itemReportFreshness(report.source_updated_at, now);
  const stableHref = persistentItemReportPath(report.kind, report.key);
  const isComplete = report.status === "complete" && report.current_value !== null;

  const direction: PriceMovementDirection = report.change.direction ?? "unchanged";
  const hasChange = report.change.absolute !== null && report.change.direction !== null;
  const directionLabel = !hasChange
    ? isAr
      ? "لا يوجد رصد سابق"
      : "No previous reading"
    : direction === "up"
      ? isAr
        ? "ارتفاع"
        : "Rising"
      : direction === "down"
        ? isAr
          ? "انخفاض"
          : "Falling"
        : isAr
          ? "دون تغيير"
          : "Unchanged";

  const points = report.series?.points ?? [];
  const compareItem: CompareItem[] =
    points.length > 0
      ? [
          {
            id: report.key,
            kind: isCurrency ? "currency" : "gold",
            ref: report.key,
            label_ar: report.name_ar,
            label_en: report.name_en,
            unit_ar: report.unit_ar,
            unit_en: report.unit_en,
            points,
          },
        ]
      : [];

  // Show the complete stored series: from the first observation to after the
  // last one. Without a fixed range the chart's default recent window could
  // hide older recorded history.
  const firstPoint = points[0];
  const lastPoint = points[points.length - 1];
  const fixedRange =
    firstPoint && lastPoint
      ? { start: firstPoint.t, end: lastPoint.t + 1 }
      : undefined;

  const title = isAr
    ? `تقرير سعر ${name} — تحديث تلقائي`
    : `${name} price report — automatically updated`;

  const explanation: string[] = [];
  if (isComplete) {
    explanation.push(
      isAr
        ? `آخر سعر مسجّل لـ${name} هو ${formatNumber(report.current_value, locale, isCurrency ? 4 : 2)} ${unitSuffix}، مسجّل في ${formatDateTime(report.current_at, locale)} بتوقيت القاهرة.`
        : `The latest recorded price for ${name} is ${formatNumber(report.current_value, locale, isCurrency ? 4 : 2)} ${unitSuffix}, recorded on ${formatDateTime(report.current_at, locale)} (Africa/Cairo).`
    );
    if (hasChange) {
      const absolute = report.change.absolute!;
      const percent = report.change.percent;
      explanation.push(
        isAr
          ? `التغير عن الرصد السابق (${formatNumber(report.previous_value, locale, isCurrency ? 4 : 2)} ج.م بتاريخ ${formatDateTime(report.previous_at, locale)}) هو ${signedNumber(absolute)}${formatNumber(absolute, locale, isCurrency ? 4 : 2)} ج.م${percent === null ? "" : ` (${signedNumber(percent)}${formatNumber(percent, locale, 2)}%)`}.`
          : `Compared with the previous reading (${formatNumber(report.previous_value, locale, isCurrency ? 4 : 2)} EGP on ${formatDateTime(report.previous_at, locale)}), the change is ${signedNumber(absolute)}${formatNumber(absolute, locale, isCurrency ? 4 : 2)} EGP${percent === null ? "" : ` (${signedNumber(percent)}${formatNumber(percent, locale, 2)}%)`}.`
      );
    } else {
      explanation.push(
        isAr
          ? "لا يوجد رصد سابق كافٍ لحساب تغير موثوق، لذلك لا يُعرض رقم تغير بدلًا من اختراعه."
          : "There is not enough previous data to calculate a reliable change, so no change figure is shown instead of inventing one."
      );
    }
    if (report.range) {
      explanation.push(
        isAr
          ? `تغطي السلسلة ${formatNumber(report.range.samples, locale, 0)} قراءة فعلية من ${formatDateTime(report.range.first_at, locale)} إلى ${formatDateTime(report.range.last_at, locale)}. أعلى قراءة ${formatNumber(report.range.high, locale, isCurrency ? 4 : 2)} ج.م وأدنى قراءة ${formatNumber(report.range.low, locale, isCurrency ? 4 : 2)} ج.م.`
          : `The series contains ${formatNumber(report.range.samples, locale, 0)} actual readings from ${formatDateTime(report.range.first_at, locale)} to ${formatDateTime(report.range.last_at, locale)}. The highest reading was ${formatNumber(report.range.high, locale, isCurrency ? 4 : 2)} EGP and the lowest was ${formatNumber(report.range.low, locale, isCurrency ? 4 : 2)} EGP.`
      );
    }
    explanation.push(
      isAr
        ? "يُحدَّث هذا التقرير في مكانه عند تسجيل سعر جديد صالح، ويُتخطى التحديث عندما لا تتغير البيانات. كل نقطة في المخطط قراءة فعلية مخزنة، ولا تُملأ الفجوات بقيم تقديرية."
        : "This report is updated in place when a valid new price is recorded and skipped when the data has not changed. Every chart point is an actual stored reading; gaps are never filled with estimates."
    );
  } else {
    explanation.push(
      isAr
        ? `لا توجد حاليًا قراءة مخزنة لـ${name}. تعرض هذه الصفحة حالة البيانات الحقيقية بدلًا من تقدير سعر، وستُحدَّث تلقائيًا عند تسجيل أول سعر صالح.`
        : `There is currently no stored reading for ${name}. This page shows the real data state instead of an estimated price, and it will update automatically when the first valid price is recorded.`
    );
  }

  const shareCurrent = isComplete
    ? {
        id: `report-${report.kind}-${report.key}`,
        kind: (isCurrency ? "currency" : unit === "coin" ? "coin" : "karat") as
          | "currency"
          | "coin"
          | "karat",
        label_ar: title,
        label_en: title,
        href: stableHref,
        value: {
          sell: report.current_value ?? undefined,
          unit_ar: report.unit_ar,
          unit_en: report.unit_en,
          suffix_ar: "ج.م",
          suffix_en: "EGP",
          updatedAt: report.source_updated_at,
        },
        series: points,
        note_ar: "القيمة المعروضة هي آخر قراءة فعلية مخزنة لهذا العنصر.",
        note_en: "The value shown is the latest actual stored reading for this item.",
      }
    : undefined;

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8">
      <Link
        href="/news"
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-[var(--apple-blue)]"
      >
        <ArrowLeft className="size-4" />
        {isAr ? "كل الأخبار والتقارير" : "All news and reports"}
      </Link>

      <div className="mt-5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <Link
          href={`/news/${isCurrency ? "currency" : "gold"}`}
          className="inline-flex items-center gap-1 rounded-full border border-[var(--apple-blue)]/25 bg-secondary px-3 py-1 font-medium text-[var(--apple-blue)] transition-colors hover:bg-secondary"
        >
          <Coins className="size-3.5" />
          {isAr ? "تقارير الأسعار" : "Price reports"}
        </Link>
        <span className="inline-flex items-center gap-1">
          <CalendarDays className="size-3.5" />
          {isAr ? "آخر تحديث: " : "Last update: "}
          {formatDateTime(report.source_updated_at, locale)}
        </span>
        <span
          className={cn(
            "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-medium",
            freshTone(freshness)
          )}
        >
          <RefreshCw className="size-3" />
          {freshLabel(freshness, isAr)}
        </span>
      </div>

      <h1 className="mt-3 text-balance text-[28px] leading-[1.1] font-semibold tracking-[-0.02em] text-foreground sm:text-3xl">
        {title}
      </h1>
      <p className="mt-2 max-w-3xl text-pretty text-sm leading-relaxed text-muted-foreground">
        {isAr
          ? `تقرير دائم لـ${name} برابط ثابت، مبني فقط على القراءات المسجلة فعليًا في سجل أسعار منصة ذهب. لا يحتوي على أسعار تقديرية.`
          : `A persistent report for ${name} at a stable URL, built only from readings actually stored in Dhahab's price history. It contains no estimated prices.`}
      </p>

      <div className="mt-5 flex flex-wrap items-center gap-2">
        <SaveItemButton
          item={{
            item_type: isCurrency ? "currency" : "karat",
            item_key: report.key,
            label_ar: report.name_ar,
            label_en: report.name_en,
            href: report.href,
          }}
        />
        {shareCurrent && (
          <SharePriceImage
            prices={[]}
            lastUpdate={report.source_updated_at}
            current={shareCurrent}
          />
        )}
      </div>

      {!isComplete ? (
        <Card className="mt-6 border-amber-500/25 bg-amber-500/5">
          <CardContent className="flex items-start gap-3 p-5">
            <AlertTriangle className="mt-0.5 size-5 shrink-0 text-amber-400" />
            <div>
              <p className="font-semibold text-amber-300">
                {isAr ? "لا تتوفر قراءة مخزنة بعد" : "No stored reading yet"}
              </p>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                {isAr
                  ? `لم تُسجَّل أي قراءة صالحة لـ${name}. لم يتم تعويض القيمة المفقودة برقم من عنصر آخر أو من يوم سابق.`
                  : `No valid reading has been recorded for ${name}. The missing value was not replaced with another item's or another day's number.`}
              </p>
            </div>
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label={isAr ? "السعر الحالي" : "Current price"}
              value={formatNumber(report.current_value, locale, isCurrency ? 4 : 2)}
              suffix={unitSuffix}
              accent
            />
            <StatCard
              label={isAr ? "التغير" : "Change"}
              value={
                hasChange
                  ? `${signedNumber(report.change.absolute)}${formatNumber(report.change.absolute, locale, isCurrency ? 4 : 2)}`
                  : "—"
              }
              suffix={
                report.change.percent === null
                  ? directionLabel
                  : `${signedNumber(report.change.percent)}${formatNumber(report.change.percent, locale, 2)}%`
              }
              tone={hasChange ? direction : "muted"}
              direction={hasChange ? direction : "unchanged"}
            />
            <StatCard
              label={isAr ? "الرصد السابق" : "Previous reading"}
              value={formatNumber(report.previous_value, locale, isCurrency ? 4 : 2)}
              suffix={report.previous_at ? formatDate(report.previous_at, locale) : directionLabel}
            />
            <StatCard
              label={isAr ? "آخر تحديث" : "Last update"}
              value={formatDate(report.source_updated_at, locale)}
              suffix={freshLabel(freshness, isAr)}
            />
          </div>

          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            <StatCard
              label={isAr ? "أعلى قراءة" : "Highest reading"}
              value={formatNumber(report.range?.high, locale, isCurrency ? 4 : 2)}
              suffix={isAr ? "ج.م" : "EGP"}
            />
            <StatCard
              label={isAr ? "أدنى قراءة" : "Lowest reading"}
              value={formatNumber(report.range?.low, locale, isCurrency ? 4 : 2)}
              suffix={isAr ? "ج.م" : "EGP"}
            />
            <StatCard
              label={isAr ? "عدد القراءات" : "Readings"}
              value={formatNumber(report.range?.samples, locale, 0)}
              suffix={isAr ? "قراءة فعلية" : "actual readings"}
            />
          </div>
        </>
      )}

      <Card className="mt-6 border-border bg-card">
        <CardContent className="p-5 sm:p-6">
          <h2 className="flex items-center gap-2 text-[17px] leading-snug font-semibold tracking-[-0.02em] text-foreground">
            {direction === "down" ? (
              <TrendingDown className="size-5 text-[var(--apple-blue)]" />
            ) : (
              <TrendingUp className="size-5 text-[var(--apple-blue)]" />
            )}
            {isAr ? "السجل التاريخي الكامل" : "Full price history"}
          </h2>
          {compareItem.length > 0 ? (
            <div className="mt-4">
              <PriceHistoryChart
                items={compareItem}
                fixedRange={fixedRange}
                showStats={false}
                showPeriodControls={false}
                latestTimestamp={report.source_updated_at}
                emptyMessage={{
                  ar: "لا توجد نقاط مسجلة كافية لرسم المخطط.",
                  en: "Not enough recorded points to draw the chart.",
                }}
                note={{
                  ar: "كل نقطة في المخطط قراءة فعلية مخزنة. لا يتم اختراع قيم بين النقاط.",
                  en: "Every chart point is an actual stored reading. No values are invented between points.",
                }}
              />
            </div>
          ) : (
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
              {isAr
                ? "لا توجد نقاط مسجلة لهذا العنصر بعد، لذلك لا يُعرض مخطط بديل."
                : "No recorded points exist for this item yet, so no substitute chart is shown."}
            </p>
          )}
        </CardContent>
      </Card>

      <Card className="mt-6 border-border bg-card">
        <CardContent className="p-5 sm:p-6">
          <h2 className="flex items-center gap-2 text-[17px] leading-snug font-semibold tracking-[-0.02em] text-foreground">
            {direction === "down" ? (
              <TrendingDown className="size-5 text-[var(--apple-blue)]" />
            ) : (
              <TrendingUp className="size-5 text-[var(--apple-blue)]" />
            )}
            {isAr ? "قراءة التقرير" : "Report explanation"}
          </h2>
          <div className="mt-3 space-y-3 text-sm leading-relaxed text-muted-foreground">
            {explanation.map((paragraph) => (
              <p key={paragraph}>{paragraph}</p>
            ))}
          </div>
          <p className="mt-4 rounded-lg border border-border bg-muted/30 px-3 py-2 text-xs leading-relaxed text-muted-foreground">
            {isAr
              ? `المصدر: سجل الأسعار الداخلي لمنصة ذهب${isCurrency ? " ولقطات أسعار الصرف اليومية المخزنة" : ""}. التوقيت: ${TIMEZONE}. هذا التقرير معلوماتي ولا يُعد نصيحة استثمارية.`
              : `Source: Dhahab's internal price history${isCurrency ? " and stored daily exchange-rate snapshots" : ""}. Timezone: ${TIMEZONE}. This report is informational and is not investment advice.`}
          </p>
        </CardContent>
      </Card>

      <div className="mt-6 flex flex-wrap items-center gap-2">
        <Link
          href={`/news/${isCurrency ? "currency" : "gold"}`}
          className={buttonVariants({ variant: "outline", size: "sm" })}
        >
          <ArrowLeft className="size-3.5" />
          {isAr ? "كل تقارير الأسعار" : "All price reports"}
        </Link>
        <Link href={report.href} className={buttonVariants({ variant: "outline", size: "sm" })}>
          {isAr ? `صفحة ${name}` : `${name} page`}
          <ArrowUpRight className="size-3.5" />
        </Link>
      </div>
    </div>
  );
}

function StatCard({
  label,
  value,
  suffix,
  accent,
  tone = "muted",
  direction = "unchanged",
}: {
  label: string;
  value: string;
  suffix?: string;
  accent?: boolean;
  tone?: PriceMovementDirection | "muted";
  direction?: PriceMovementDirection;
}) {
  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <p className="text-[11px] text-muted-foreground">{label}</p>
      <p
        className={cn(
          "mt-1 font-mono text-[21px] leading-snug font-semibold tracking-[-0.02em] tabular-nums",
          accent
            ? "text-[var(--apple-blue)]"
            : tone === "muted"
              ? "text-foreground"
              : directionTextClass(direction)
        )}
      >
        {value}
      </p>
      {suffix && <p className="mt-0.5 text-[11px] text-muted-foreground">{suffix}</p>}
    </div>
  );
}
