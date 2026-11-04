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
import { getServerTranslator } from "@/lib/server-language";
import { toPublicHref } from "@/lib/url-obfuscation";

const SITE_URL = "https://egoldlive.com";
export const REPORT_TIMEZONE = "Africa/Cairo";

export interface ItemReportPageData {
  report: ItemReport;
  /** Older report date, or null when this is the first stored day. */
  previousDate: string | null;
  /** Newer report date, or null when this is the latest stored day. */
  nextDate: string | null;
}

function dateLabel(dateKey: string, lang: "ar" | "en" = "ar"): string {
  const time = parseTimestamp(dateKey);
  if (time === null) return dateKey;
  try {
    return new Intl.DateTimeFormat(lang === "ar" ? "ar-EG" : "en-GB", {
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
  const { lang, t } = await getServerTranslator();
  const report = await loadItemReport(kind, key, dateKey);
  if (!report) {
    return {
      title: t("seo.report.notFound"),
      robots: { index: false, follow: false },
    };
  }

  const label = dateLabel(dateKey, lang);
  const name = lang === "ar" ? report.name_ar : report.name_en;
  const nameEn = report.name_en;
  // A dated report stays reachable for old links, but its canonical address is
  // the persistent per-item URL so updates never create duplicate pages.
  const canonical = toPublicHref(persistentItemReportPath(kind, key));
  const title = t("seo.report.dailyTitle")
    .replace("{name}", name)
    .replace("{date}", label);

  let description: string;
  if (kind === "gold" && report.metric) {
    const metric = report.metric;
    description = t("seo.report.goldComplete")
      .replace("{name}", name)
      .replace("{date}", label)
      .replace("{last}", num(metric.last, 2))
      .replace("{sign}", metric.change >= 0 ? "+" : "")
      .replace("{change}", num(metric.change, 2))
      .replace("{pct}", num(metric.change_pct, 2))
      .replace("{samples}", num(metric.samples, 0))
      .replace("{high}", num(metric.high, 2))
      .replace("{low}", num(metric.low, 2));
  } else if (kind === "gold") {
    description = t("seo.report.goldMissing")
      .replace("{name}", name)
      .replace("{date}", label);
  } else if (report.currency && report.currency.rate !== null) {
    const currency = report.currency;
    description =
      t("seo.report.currencyRate")
        .replace("{name}", name)
        .replace("{rate}", num(currency.rate, 4))
        .replace(
          "{date}",
          currency.observed_on
            ? lang === "ar"
              ? ` بتاريخ ${currency.observed_on}`
              : ` dated ${currency.observed_on}`
            : ""
        ) +
      (currency.change !== null
        ? t("seo.report.currencyChanged")
            .replace("{sign}", currency.change >= 0 ? "+" : "")
            .replace("{change}", num(currency.change, 4))
            .replace("{pct}", num(currency.change_pct, 2))
        : t("seo.report.currencyUnchanged"));
  } else {
    description = t("seo.report.currencyMissing")
      .replace("{name}", name)
      .replace("{date}", label);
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
      siteName: lang === "ar" ? "ذهب" : "Dhahab",
      locale: lang === "ar" ? "ar_EG" : "en_US",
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
  const url = `${SITE_URL}${toPublicHref(
    persistentItemReportPath(report.kind, report.key)
  )}`;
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
          { "@type": "ListItem", position: 2, name: "الأخبار", item: `${SITE_URL}${toPublicHref("/news")}` },
          { "@type": "ListItem", position: 3, name: report.name_ar, item: `${SITE_URL}${toPublicHref(report.href)}` },
          { "@type": "ListItem", position: 4, name: label, item: url },
        ],
      },
    ],
  };
}
