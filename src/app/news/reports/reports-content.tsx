"use client";

import Link from "next/link";
import { useState } from "react";
import { AlertTriangle, Coins, RefreshCw, Share2 } from "lucide-react";
import { NewsTabs } from "@/components/news/news-tabs";
import { SharePriceImage, type ShareTarget } from "@/components/share/share-price-image";
import { useLanguage } from "@/contexts/language-context";
import { useNow } from "@/hooks/use-hydration";
import { parseTimestamp } from "@/lib/daily-report-core";
import { directionTextClass, signedNumber } from "@/lib/price-direction";
import {
  itemReportFreshness,
  persistentItemReportPath,
  type PersistentItemReport,
} from "@/lib/persistent-report-core";
import { cn } from "@/lib/utils";

const TIMEZONE = "Africa/Cairo";

function formatNumber(value: number | null | undefined, locale: string, digits = 2): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return value.toLocaleString(locale, { maximumFractionDigits: digits });
}

function formatDate(iso: string | null, locale: string): string {
  if (!iso) return "—";
  const time = parseTimestamp(iso);
  if (time === null) return "—";
  return new Intl.DateTimeFormat(locale, {
    timeZone: TIMEZONE,
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(time));
}

export default function ReportsContent({
  gold,
  currency,
}: {
  gold: PersistentItemReport[];
  currency: PersistentItemReport[];
}) {
  const { lang } = useLanguage();
  const isAr = lang === "ar";
  const locale = isAr ? "ar-EG" : "en-GB";
  const now = useNow(60_000);

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="space-y-8">
        <div className="flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-full bg-secondary">
            <Coins className="size-5 text-[var(--apple-blue)]" />
          </div>
          <div>
            <h1 className="text-[28px] leading-[1.1] font-semibold tracking-[-0.02em] text-foreground">
              {isAr ? "تقارير الأسعار" : "Price reports"}
            </h1>
            <p className="text-sm text-muted-foreground">
              {isAr
                ? "تقرير دائم لكل عيار وعملة برابط ثابت، يُحدَّث في مكانه عند تسجيل سعر جديد."
                : "One persistent report per karat and currency at a stable URL, updated in place when a new price is recorded."}
            </p>
          </div>
        </div>

        <NewsTabs active="reports" />

        <ReportGroup
          title={isAr ? "الذهب والفضة" : "Gold and silver"}
          reports={gold}
          isAr={isAr}
          locale={locale}
          now={now}
        />

        <ReportGroup
          title={isAr ? "العملات مقابل الجنيه المصري" : "Currencies against the Egyptian pound"}
          reports={currency}
          isAr={isAr}
          locale={locale}
          now={now}
        />

        <p className="text-xs leading-relaxed text-muted-foreground">
          {isAr
            ? "كل تقرير يُبنى فقط من القراءات المسجلة في قاعدة البيانات. العنصر الذي لا توجد له قراءة بعد يظهر بحالة صريحة بدلًا من تقدير سعر، وسيُحدَّث تلقائيًا عند وصول أول سعر صالح."
            : "Every report is built only from readings stored in the database. An item without a reading shows an explicit state instead of an estimated price and updates automatically when the first valid price arrives."}
        </p>
      </div>
    </div>
  );
}

function ReportGroup({
  title,
  reports,
  isAr,
  locale,
  now,
}: {
  title: string;
  reports: PersistentItemReport[];
  isAr: boolean;
  locale: string;
  now: number;
}) {
  return (
    <section className="space-y-3">
      <h2 className="text-[17px] leading-snug font-semibold tracking-[-0.02em] text-foreground">
        {title}
      </h2>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {reports.map((report) => (
          <ReportCard
            key={`${report.kind}:${report.key}`}
            report={report}
            isAr={isAr}
            locale={locale}
            now={now}
          />
        ))}
      </div>
    </section>
  );
}

function ReportCard({
  report,
  isAr,
  locale,
  now,
}: {
  report: PersistentItemReport;
  isAr: boolean;
  locale: string;
  now: number;
}) {
  const href = persistentItemReportPath(report.kind, report.key);
  const complete = report.status === "complete" && report.current_value !== null;
  const freshness = itemReportFreshness(report.source_updated_at, now);
  const direction = report.change.direction ?? "unchanged";
  const name = isAr ? report.name_ar : report.name_en;
  const unit = isAr ? report.unit_ar : report.unit_en;
  const [shareOpen, setShareOpen] = useState(false);

  const digits = report.kind === "currency" ? 4 : 2;
  const changeText =
    report.change.absolute === null
      ? isAr
        ? "لا يوجد رصد سابق"
        : "No previous reading"
      : `${isAr ? "التغيّر" : "Change"}: ${signedNumber(report.change.absolute)}${formatNumber(
          report.change.absolute,
          locale,
          digits
        )}${
          report.change.percent === null
            ? ""
            : ` (${signedNumber(report.change.percent)}${formatNumber(
                report.change.percent,
                locale,
                2
              )}%)`
        }`;

  const shareTarget: ShareTarget = {
    id: `report-${report.kind}-${report.key}`,
    kind: "report",
    label_ar: report.name_ar,
    label_en: report.name_en,
    href,
    value: complete
      ? {
          sell: report.current_value ?? undefined,
          unit_ar: report.unit_ar,
          unit_en: report.unit_en,
          suffix_ar: "ج.م",
          suffix_en: "EGP",
          updatedAt: report.source_updated_at,
          stale: freshness === "stale",
        }
      : undefined,
    series: report.series?.points ?? [],
    note_ar: changeText,
    note_en: changeText,
  };

  return (
    <div className="relative">
      <Link
        href={href}
        className="group block rounded-xl border border-border bg-card p-4 pe-12 transition-colors hover:border-[var(--apple-blue)]/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="font-semibold text-foreground">{name}</p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              {isAr ? `${unit} / ج.م` : `${unit} / EGP`}
            </p>
          </div>
        </div>

        {complete ? (
          <>
            <p className="mt-3 font-mono text-[22px] leading-tight font-semibold tracking-[-0.02em] tabular-nums text-foreground">
              {formatNumber(report.current_value, locale, digits)}
            </p>
            <div className="mt-1 flex items-center gap-2 text-xs">
              {report.change.absolute === null ? (
                <span className="text-muted-foreground">
                  {isAr ? "لا يوجد رصد سابق" : "No previous reading"}
                </span>
              ) : (
                <span className={cn("font-medium", directionTextClass(direction))}>
                  {signedNumber(report.change.absolute)}
                  {formatNumber(report.change.absolute, locale, digits)}
                  {report.change.percent === null
                    ? ""
                    : ` (${signedNumber(report.change.percent)}${formatNumber(report.change.percent, locale, 2)}%)`}
                </span>
              )}
            </div>
            <p className="mt-2 flex items-center gap-1 text-[11px] text-muted-foreground">
              <RefreshCw className="size-3" />
              {isAr ? "آخر تحديث: " : "Updated: "}
              {formatDate(report.source_updated_at, locale)}
            </p>
          </>
        ) : (
          <div className="mt-3 flex items-start gap-2 rounded-lg border border-amber-500/25 bg-amber-500/5 px-2.5 py-2 text-[11px] leading-relaxed text-amber-500">
            <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
            <span>
              {isAr
                ? "لا توجد قراءة مخزنة بعد. ستُضاف تلقائيًا عند تسجيل أول سعر صالح."
                : "No stored reading yet. It will appear automatically when the first valid price is recorded."}
            </span>
          </div>
        )}

        {complete && freshness === "stale" && (
          <p className="mt-1 text-[11px] text-amber-500">
            {isAr ? "آخر قراءة قديمة نسبيًا" : "The latest reading is relatively old"}
          </p>
        )}
      </Link>

      <button
        type="button"
        onClick={() => setShareOpen(true)}
        aria-label={isAr ? `مشاركة تقرير ${name}` : `Share ${name} report`}
        title={isAr ? "مشاركة التقرير" : "Share report"}
        className="absolute end-2 top-2 z-10 flex size-8 items-center justify-center rounded-full border border-border bg-background/85 text-muted-foreground backdrop-blur transition-colors hover:text-[var(--apple-blue)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
      >
        <Share2 className="size-4" />
      </button>

      <SharePriceImage
        prices={[]}
        current={shareTarget}
        lastUpdate={report.source_updated_at}
        stale={freshness === "stale"}
        open={shareOpen}
        onOpenChange={setShareOpen}
        hideTrigger
      />
    </div>
  );
}
