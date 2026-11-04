import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { parseTimestamp } from "@/lib/daily-report-core";
import {
  itemReportDates,
  loadItemReport,
  type ItemReport,
  type ItemReportKind,
} from "@/lib/item-reports";
import { persistentItemReportPath } from "@/lib/persistent-report-core";

const SITE_URL = "https://egoldlive.com";
export const REPORT_TIMEZONE = "Africa/Cairo";

export interface ItemReportPageData {
  report: ItemReport;
  /** Older report date, or null when this is the first stored day. */
  previousDate: string | null;
  /** Newer report date, or null when this is the latest stored day. */
  nextDate: string | null;
}

function dateLabel(dateKey: string): string {
  const time = parseTimestamp(dateKey);
  if (time === null) return dateKey;
  try {
    return new Intl.DateTimeFormat("ar-EG", {
      timeZone: REPORT_TIMEZONE,
      dateStyle: "full",
    }).format(new Date(time));
  } catch {
    return dateKey;
  }
}

function num(value: number | null | undefined, digits: number): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return value.toLocaleString("en-US", { maximumFractionDigits: digits });
}

/**
 * Loads one item's report plus its neighbouring stored dates.
 *
 * A missing date or an item that does not exist in the stored payload returns
 * the normal 404 rather than an empty page that would look like real data.
 */
export async function getItemReportPageData(
  kind: ItemReportKind,
  key: string,
  dateKey: string
): Promise<ItemReportPageData> {
  const report = await loadItemReport(kind, key, dateKey);
  if (!report) notFound();

  const dates = await itemReportDates(kind, key);
  const index = dates.indexOf(dateKey);
  const previousDate = index >= 0 ? dates[index + 1] ?? null : null;
  const nextDate = index > 0 ? dates[index - 1] : null;

  return { report, previousDate, nextDate };
}

/**
 * Builds the page title, description, canonical URL and social image for one
 * item/day. Every sentence is derived from the stored report; nothing is
 * described that the report does not contain.
 */
export async function buildItemReportMetadata(
  kind: ItemReportKind,
  key: string,
  dateKey: string
): Promise<Metadata> {
  const report = await loadItemReport(kind, key, dateKey);
  if (!report) {
    return {
      title: "التقرير غير موجود",
      robots: { index: false, follow: false },
    };
  }

  const label = dateLabel(dateKey);
  const name = report.name_ar;
  const nameEn = report.name_en;
  // A dated report stays reachable for old links, but its canonical address is
  // the persistent per-item URL so updates never create duplicate pages.
  const canonical = persistentItemReportPath(kind, key);
  const title = `تقرير ${name} اليومي — ${label}`;

  let description: string;
  if (kind === "gold" && report.metric) {
    const metric = report.metric;
    description =
      `تقرير ${name} ليوم ${label}: آخر قراءة مسجلة ${num(metric.last, 2)} ج.م، ` +
      `بتغير ${metric.change >= 0 ? "+" : ""}${num(metric.change, 2)} ج.م ` +
      `(${metric.change_pct >= 0 ? "+" : ""}${num(metric.change_pct, 2)}%) ` +
      `خلال ${num(metric.samples, 0)} قراءة فعلية. أعلى ${num(metric.high, 2)} وأدنى ${num(metric.low, 2)} ج.م.`;
  } else if (kind === "gold") {
    description = `لم تُسجَّل قراءة لـ${name} يوم ${label}. يعرض التقرير غياب البيانات بدلًا من تقدير سعر.`;
  } else if (report.currency && report.currency.rate !== null) {
    const currency = report.currency;
    description =
      `سعر ${name} مقابل الجنيه المصري: ${num(currency.rate, 4)} ج.م لكل وحدة ` +
      `حسب آخر لقطة يومية مخزنة${currency.observed_on ? ` بتاريخ ${currency.observed_on}` : ""}` +
      (currency.change !== null
        ? `، بتغير ${currency.change >= 0 ? "+" : ""}${num(currency.change, 4)} ج.م (${num(currency.change_pct, 2)}%).`
        : "، دون رصد سابق كافٍ لحساب تغير.");
  } else {
    description = `لا توجد لقطة مخزنة لسعر ${name} يوم ${label}. لا يعرض التقرير سعرًا مقدّرًا.`;
  }

  const image = `/og/item/${kind}/${encodeURIComponent(key)}/${dateKey}`;
  const imageAlt = `${nameEn} daily market report, ${dateKey}`;

  return {
    title,
    description,
    alternates: { canonical },
    robots: { index: true, follow: true },
    openGraph: {
      type: "article",
      title,
      description,
      url: `${SITE_URL}${canonical}`,
      siteName: "ذهب",
      locale: "ar_EG",
      images: [{ url: image, width: 1200, height: 630, alt: imageAlt }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [{ url: image, alt: imageAlt }],
    },
  };
}

/**
 * Structured data for an item report. `datePublished` is the stored Cairo day
 * start and `dateModified` is the report's actual generation time; both are
 * omitted when the stored payload does not contain a parseable timestamp.
 */
export function itemReportJsonLd(data: ItemReportPageData) {
  const { report } = data;
  const url = `${SITE_URL}${persistentItemReportPath(report.kind, report.key)}`;
  const start = parseTimestamp(report.report.range?.start ?? "");
  const modified = parseTimestamp(report.report.generated_at ?? "");
  const label = dateLabel(report.report.report_date);

  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "NewsArticle",
        "@id": `${url}#report`,
        headline: `تقرير ${report.name_ar} اليومي — ${label}`,
        name: `تقرير ${report.name_ar} اليومي — ${label}`,
        url,
        mainEntityOfPage: { "@type": "WebPage", "@id": url },
        ...(start !== null ? { datePublished: new Date(start).toISOString() } : {}),
        ...(modified !== null ? { dateModified: new Date(modified).toISOString() } : {}),
        inLanguage: "ar-EG",
        isAccessibleForFree: true,
        about: { "@type": "Thing", name: report.name_ar },
        author: { "@id": `${SITE_URL}/#organization` },
        publisher: { "@id": `${SITE_URL}/#organization` },
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "الرئيسية", item: SITE_URL },
          { "@type": "ListItem", position: 2, name: "الأخبار", item: `${SITE_URL}/news` },
          { "@type": "ListItem", position: 3, name: report.name_ar, item: `${SITE_URL}${report.href}` },
          { "@type": "ListItem", position: 4, name: label, item: url },
        ],
      },
    ],
  };
}
