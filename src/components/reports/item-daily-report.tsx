"use client";

import Link from "next/link";
import { AlertTriangle, ArrowLeft, ArrowUpRight, CalendarDays, Coins, TrendingDown, TrendingUp } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import PriceHistoryChart from "@/components/charts/price-history-chart";
import { SaveItemButton } from "@/components/account/SaveItemButton";
import { SharePriceImage } from "@/components/share/share-price-image";
import { useLanguage } from "@/contexts/language-context";
import { parseTimestamp } from "@/lib/daily-report-core";
import { priceDirection } from "@/lib/price-direction";
import type { CompareItem } from "@/lib/compare";
import type { ItemReport } from "@/lib/item-reports";
import { cn } from "@/lib/utils";

const TIMEZONE = "Africa/Cairo";

function formatNumber(value: number | null | undefined, locale: string, digits = 2): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return value.toLocaleString(locale, {
    maximumFractionDigits: digits,
    minimumFractionDigits: 0,
  });
}

function formatDate(dateKey: string, locale: string, full = true): string {
  const time = parseTimestamp(dateKey);
  if (time === null) return dateKey;
  return new Intl.DateTimeFormat(locale, {
    timeZone: TIMEZONE,
    dateStyle: full ? "full" : "medium",
  }).format(new Date(time));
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

/**
 * One item's daily report.
 *
 * Every visible figure comes from the stored report payload. When a price or a
 * currency observation is missing the page states that explicitly and renders
 * no substitute number; the chart is omitted instead of drawing an estimate.
 */
export function ItemDailyReport({
  report,
  previousDate,
  nextDate,
}: {
  report: ItemReport;
  previousDate: string | null;
  nextDate: string | null;
}) {
  const { lang } = useLanguage();
  const isAr = lang === "ar";
  const locale = isAr ? "ar-EG" : "en-GB";
  const dateKey = report.report.report_date;
  const dateLabel = formatDate(dateKey, locale);
  const name = isAr ? report.name_ar : report.name_en;
  const unit = isAr ? report.unit_ar : report.unit_en;

  const isGold = report.kind === "gold";
  const metric = report.metric;
  const currency = report.currency;
  const missing = report.missing;

  const hasValue = isGold ? Boolean(metric) : Boolean(currency && currency.rate !== null);
  const lastValue = isGold ? metric?.last ?? null : currency?.rate ?? null;
  const change = isGold ? metric?.change ?? null : currency?.change ?? null;
  const changePct = isGold ? metric?.change_pct ?? null : currency?.change_pct ?? null;
  const low = isGold ? metric?.low ?? null : null;
  const high = isGold ? metric?.high ?? null : null;
  const samples = isGold ? metric?.samples ?? 0 : 0;
  const observedOn = currency?.observed_on ?? null;
  const previousRate = currency?.previous_rate ?? null;
  const previousOn = currency?.previous_on ?? null;
  const exactObservation = currency?.status === "exact";

  const startMs = parseTimestamp(report.report.range.start);
  const endMs = parseTimestamp(report.report.range.end);
  const fixedRange =
    startMs !== null && endMs !== null && endMs > startMs
      ? { start: startMs, end: endMs }
      : undefined;

  const compareItem: CompareItem[] =
    report.series && report.series.points.length > 0
      ? [
          {
            id: report.key,
            kind: isGold ? "gold" : "currency",
            ref: report.key,
            label_ar: report.name_ar,
            label_en: report.name_en,
            unit_ar: report.unit_ar,
            unit_en: report.unit_en,
            points: report.series.points,
          },
        ]
      : [];

  const title = isAr
    ? `تقرير ${name} اليومي — ${dateLabel}`
    : `${name} daily report — ${dateLabel}`;

  const explanation = isGold
    ? metric
      ? isAr
        ? [
            `يسجل هذا التقرير ${formatNumber(samples, locale, 0)} قراءة فعلية لـ${name} خلال يوم ${dateLabel} بتوقيت القاهرة. بدأ السعر عند ${formatNumber(metric.first, locale)} ج.م ${unit === "قطعة" ? "للقطعة" : "للجرام"} وانتهى عند ${formatNumber(metric.last, locale)} ج.م، أي تغيرًا قدره ${formatNumber(metric.change, locale)} ج.م (${formatNumber(metric.change_pct, locale)}%).`,
            `أعلى قراءة مسجلة كانت ${formatNumber(metric.high, locale)} ج.م وأدنى قراءة ${formatNumber(metric.low, locale)} ج.م. الفارق بينهما يعكس تقلب اليوم المسجل فقط، وليس توقعًا لحركة السعر.`,
            `تغطي القراءات الفترة من ${formatDateTime(metric.first_at, locale)} إلى ${formatDateTime(metric.last_at, locale)}. قد لا تمثل كل ساعات السوق، ولذلك لا تُستخدم أي قيمة تقديرية لملء الفراغات.`,
          ]
        : [
            `This report is based on ${formatNumber(samples, locale, 0)} actual readings for ${name} on ${dateLabel} (Africa/Cairo). The recorded price moved from ${formatNumber(metric.first, locale)} EGP to ${formatNumber(metric.last, locale)} EGP, a change of ${formatNumber(metric.change, locale)} EGP (${formatNumber(metric.change_pct, locale)}%).`,
            `The highest recorded reading was ${formatNumber(metric.high, locale)} EGP and the lowest was ${formatNumber(metric.low, locale)} EGP. That range describes only the recorded volatility of the day, not a forecast.`,
            `Readings cover ${formatDateTime(metric.first_at, locale)} to ${formatDateTime(metric.last_at, locale)}. They may not represent every trading hour, so missing periods are never filled with estimates.`,
          ]
      : isAr
        ? [
            `لم تُسجَّل أي قراءة لـ${name} يوم ${dateLabel}. لا تعرض هذه الصفحة سعرًا بديلًا أو قيمة من يوم سابق؛ يمكنك الاطلاع على أحدث تقرير متاح من الروابط أدناه.`,
          ]
        : [
            `No reading for ${name} was recorded on ${dateLabel}. This page intentionally shows no substitute or previous-day price; use the links below to open the latest available report.`,
          ]
    : currency && currency.rate !== null
      ? isAr
        ? [
            `سعر ${name} مقابل الجنيه المصري وفق آخر لقطة يومية مخزنة: ${formatNumber(currency.rate, locale, 4)} ج.م لكل وحدة، ${exactObservation ? `مرصود في ${formatDate(observedOn ?? dateKey, locale, false)}` : `آخر رصد متاح بتاريخ ${formatDate(observedOn ?? dateKey, locale, false)}`}.`,
            currency.change !== null
              ? `بلغ التغير عن الرصد السابق ${formatNumber(currency.change, locale, 4)} ج.م (${formatNumber(currency.change_pct, locale)}%) مقارنةً بقيمة ${formatNumber(currency.previous_rate, locale, 4)} ج.م${previousOn ? ` بتاريخ ${formatDate(previousOn, locale, false)}` : ""}.`
              : "لا يوجد رصد سابق كافٍ لحساب تغير موثوق لهذه العملة، لذلك لا يُعرض رقم تغير.",
            "أسعار العملات تُبنى من لقطات يومية وليست قراءات داخل اليوم. اليوم الذي لا توجد فيه لقطة يُشار إليه بتاريخ آخر رصد متاح بدلًا من تقدير سعر.",
          ]
        : [
            `The ${name} rate against the Egyptian pound from the latest stored daily snapshot is ${formatNumber(currency.rate, locale, 4)} EGP per unit, ${exactObservation ? `observed on ${formatDate(observedOn ?? dateKey, locale, false)}` : `with the latest available observation on ${formatDate(observedOn ?? dateKey, locale, false)}`}.`,
            currency.change !== null
              ? `The change from the previous observation is ${formatNumber(currency.change, locale, 4)} EGP (${formatNumber(currency.change_pct, locale)}%), compared with ${formatNumber(currency.previous_rate, locale, 4)} EGP${previousOn ? ` on ${formatDate(previousOn, locale, false)}` : ""}.`
              : "There is not enough previous data to calculate a reliable change for this currency, so no change figure is shown.",
            "Currency rates come from daily snapshots, not intraday readings. A day without a snapshot is labelled with its latest available observation instead of an estimated rate.",
          ]
      : isAr
        ? ["لا توجد لقطة مخزنة لسعر هذه العملة في تاريخ التقرير. لا يتم تقدير أي سعر بديل."]
        : ["No stored snapshot exists for this currency on the report date. No substitute rate is estimated."];

  const isCoin = isGold && report.unit_en === "coin";
  const reportHref = isGold
    ? `/news/gold/${encodeURIComponent(report.key)}/${dateKey}`
    : `/news/currency/${encodeURIComponent(report.key)}/${dateKey}`;
  const observedAt = isGold ? metric?.last_at ?? null : observedOn;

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
          href={report.href}
          className="inline-flex items-center gap-1 rounded-full border border-[var(--apple-blue)]/25 bg-secondary px-3 py-1 font-medium text-[var(--apple-blue)] transition-colors hover:bg-secondary"
        >
          <Coins className="size-3.5" />
          {name}
        </Link>
        <span className="inline-flex items-center gap-1">
          <CalendarDays className="size-3.5" />
          {dateLabel}
        </span>
        <span
          className={cn(
            "inline-flex items-center rounded-full border px-2 py-0.5 font-medium",
            report.report.status === "complete"
              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-400"
              : "border-amber-500/30 bg-amber-500/10 text-amber-400"
          )}
        >
          {report.report.status === "complete"
            ? isAr
              ? "بيانات كاملة"
              : "Complete data"
            : isAr
              ? "بيانات جزئية"
              : "Partial data"}
        </span>
      </div>

      <h1 className="mt-3 text-balance text-[28px] leading-[1.1] font-semibold tracking-[-0.02em] tracking-tight text-foreground sm:text-3xl">
        {title}
      </h1>
      <p className="mt-2 max-w-3xl text-pretty text-sm leading-relaxed text-muted-foreground">
        {isAr
          ? `تقرير يومي مستقل لـ${name} مبني على القراءات المسجلة فعليًا في سجل أسعار منصة ذهب. لا يحتوي على أسعار تقديرية.`
          : `A standalone daily report for ${name}, built only from readings actually stored in Dhahab's price history. It contains no estimated prices.`}
      </p>

      <div className="mt-5 flex flex-wrap items-center gap-2">
        <SaveItemButton
          item={{
            item_type: isGold ? "karat" : "currency",
            item_key: report.key,
            label_ar: report.name_ar,
            label_en: report.name_en,
            href: report.href,
          }}
        />
        {lastValue !== null && (
          <SharePriceImage
            prices={[]}
            lastUpdate={observedAt}
            current={{
              id: `report-${report.kind}-${report.key}-${dateKey}`,
              kind: isGold ? (isCoin ? "coin" : "karat") : "currency",
              label_ar: title,
              label_en: title,
              href: reportHref,
              value: {
                sell: lastValue,
                unit_ar: report.unit_ar,
                unit_en: report.unit_en,
                suffix_ar: "ج.م",
                suffix_en: "EGP",
                updatedAt: observedAt,
              },
              series: report.series?.points ?? [],
              note_ar: "القيمة المعروضة هي آخر قراءة مسجلة في هذا التقرير اليومي فقط.",
              note_en: "The value shown is the last reading stored in this daily report only.",
            }}
          />
        )}
      </div>

      {!hasValue ? (
        <Card className="mt-6 border-amber-500/25 bg-amber-500/5">
          <CardContent className="flex items-start gap-3 p-5">
            <AlertTriangle className="mt-0.5 size-5 shrink-0 text-amber-400" />
            <div>
              <p className="font-semibold text-amber-300">
                {isAr ? "لا توجد قراءة لهذا اليوم" : "No reading for this day"}
              </p>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                {missing
                  ? isAr
                    ? `لم يتوفر رصد لـ${name} في ${dateLabel}. لم يتم تعويض القيمة المفقودة برقم من يوم آخر.`
                    : `No observation for ${name} was available on ${dateLabel}. The missing value was not replaced with another day's number.`
                  : isAr
                    ? "لا تحتوي البيانات المخزنة على قيمة صالحة لهذا العنصر في هذا التاريخ."
                    : "The stored report contains no valid value for this item on this date."}
              </p>
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard
            label={isAr ? "السعر المسجّل" : "Recorded price"}
            value={formatNumber(lastValue, locale, isGold ? 2 : 4)}
            suffix={`${isAr ? "ج.م" : "EGP"} / ${unit}`}
            accent
          />
          <StatCard
            label={isAr ? "التغير" : "Change"}
            value={
              change === null
                ? "—"
                : `${change > 0 ? "+" : ""}${formatNumber(change, locale, isGold ? 2 : 4)}`
            }
            suffix={
              changePct === null
                ? isAr
                  ? "لا يوجد رصد سابق"
                  : "no previous observation"
                : `${changePct > 0 ? "+" : ""}${formatNumber(changePct, locale, 2)}%`
            }
            tone={
              change === null
                ? "muted"
                : priceDirection(change) === "up"
                  ? "up"
                  : priceDirection(change) === "down"
                    ? "down"
                    : "muted"
            }
          />
          {isGold ? (
            <>
              <StatCard
                label={isAr ? "أعلى قراءة" : "Highest reading"}
                value={formatNumber(high, locale, 2)}
                suffix={isAr ? "ج.م" : "EGP"}
              />
              <StatCard
                label={isAr ? "أدنى قراءة" : "Lowest reading"}
                value={formatNumber(low, locale, 2)}
                suffix={isAr ? "ج.م" : "EGP"}
              />
            </>
          ) : (
            <>
              <StatCard
                label={isAr ? "الرصد السابق" : "Previous observation"}
                value={formatNumber(previousRate, locale, 4)}
                suffix={
                  previousOn
                    ? formatDate(previousOn, locale, false)
                    : isAr
                      ? "غير متاح"
                      : "not available"
                }
              />
              <StatCard
                label={isAr ? "تاريخ الرصد" : "Observation date"}
                value={formatDate(observedOn ?? dateKey, locale, false)}
                suffix={exactObservation ? (isAr ? "مطابق ليوم التقرير" : "matches report day") : isAr ? "آخر رصد متاح" : "latest available"}
              />
            </>
          )}
        </div>
      )}

      <Card className="mt-6 border-border bg-card">
        <CardContent className="p-5 sm:p-6">
          <h2 className="flex items-center gap-2 text-[17px] leading-snug font-semibold tracking-[-0.02em] text-foreground">
            <TrendingUp className="size-5 text-[var(--apple-blue)]" />
            {isAr ? "حركة السعر المسجلة" : "Recorded price movement"}
          </h2>
          {compareItem.length > 0 ? (
            <div className="mt-4">
              <PriceHistoryChart
                items={compareItem}
                fixedRange={fixedRange}
                showStats={false}
                showPeriodControls={false}
                latestTimestamp={isGold ? metric?.last_at ?? null : null}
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
                ? "لا توجد نقاط مسجلة لهذا العنصر في هذا اليوم، لذلك لا يُعرض مخطط بديل."
                : "No recorded points exist for this item on this day, so no substitute chart is shown."}
            </p>
          )}
        </CardContent>
      </Card>

      <Card className="mt-6 border-border bg-card">
        <CardContent className="p-5 sm:p-6">
          <h2 className="flex items-center gap-2 text-[17px] leading-snug font-semibold tracking-[-0.02em] text-foreground">
            <TrendingDown className="size-5 text-[var(--apple-blue)]" />
            {isAr ? "قراءة التقرير" : "Report explanation"}
          </h2>
          <div className="mt-3 space-y-3 text-sm leading-relaxed text-muted-foreground">
            {explanation.map((paragraph) => (
              <p key={paragraph}>{paragraph}</p>
            ))}
          </div>
          <p className="mt-4 rounded-lg border border-border bg-muted/30 px-3 py-2 text-xs leading-relaxed text-muted-foreground">
            {isAr
              ? `المصدر: سجل الأسعار الداخلي لمنصة ذهب${report.kind === "currency" ? " ولقطات أسعار الصرف اليومية المخزنة" : ""}. التوقيت: ${TIMEZONE}. هذا التقرير معلوماتي ولا يُعد نصيحة استثمارية.`
              : `Source: Dhahab's internal price history${report.kind === "currency" ? " and stored daily exchange-rate snapshots" : ""}. Timezone: ${TIMEZONE}. This report is informational and is not investment advice.`}
          </p>
        </CardContent>
      </Card>

      <div className="mt-6 flex flex-wrap items-center gap-2">
        {previousDate && (
          <Link
            href={`/news/${report.kind === "gold" ? "gold" : "currency"}/${encodeURIComponent(report.key)}/${previousDate}`}
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            <ArrowLeft className="size-3.5" />
            {isAr ? "التقرير السابق" : "Previous report"}
          </Link>
        )}
        {nextDate && (
          <Link
            href={`/news/${report.kind === "gold" ? "gold" : "currency"}/${encodeURIComponent(report.key)}/${nextDate}`}
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            {isAr ? "التقرير التالي" : "Next report"}
            <ArrowUpRight className="size-3.5" />
          </Link>
        )}
        <Link
          href={report.href}
          className={buttonVariants({ variant: "outline", size: "sm" })}
        >
          {isAr ? `صفحة ${name}` : `${name} page`}
          <ArrowUpRight className="size-3.5" />
        </Link>
        {report.newsId && (
          <Link
            href={`/news/${report.newsId}`}
            className={buttonVariants({ variant: "ghost", size: "sm" })}
          >
            {isAr ? "الملخص اليومي الكامل" : "Full daily summary"}
          </Link>
        )}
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
}: {
  label: string;
  value: string;
  suffix?: string;
  accent?: boolean;
  tone?: "up" | "down" | "muted";
}) {
  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <p className="text-[11px] text-muted-foreground">{label}</p>
      <p
        className={cn(
          "mt-1 font-mono text-[21px] leading-snug font-semibold tracking-[-0.02em] tabular-nums",
          accent ? "text-[var(--apple-blue)]" : tone === "up" ? "text-emerald-500" : tone === "down" ? "text-red-500" : "text-foreground"
        )}
      >
        {value}
      </p>
      {suffix && <p className="mt-0.5 text-[11px] text-muted-foreground">{suffix}</p>}
    </div>
  );
}
