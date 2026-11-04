import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { parseTimestamp } from "@/lib/daily-report-core";
import { findItemMeta, type ItemReportKind } from "@/lib/item-reports";
import {
  emptyItemReport,
  persistentItemReportPath,
  type PersistentItemReport,
} from "@/lib/persistent-report-core";
import { loadPersistentItemReport } from "@/lib/persistent-item-reports";
import { getServerTranslator } from "@/lib/server-language";
import { getTranslation } from "@/lib/translations";
import { toPublicHref } from "@/lib/url-obfuscation";

const SITE_URL = "https://egoldlive.com";
export const REPORT_TIMEZONE = "Africa/Cairo";

export interface PersistentItemReportPageData {
  report: PersistentItemReport;
}

function num(value: number | null | undefined, digits: number): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return value.toLocaleString("en-US", { maximumFractionDigits: digits });
}

function isoDate(value: string | null): string | null {
  if (!value) return null;
  const time = parseTimestamp(value);
  return time === null ? null : new Date(time).toISOString();
}

function changePhrase(
  report: PersistentItemReport,
  t: (key: string) => string = (key) => getTranslation(key, "ar")
): string {
  const { absolute, percent, direction } = report.change;
  if (absolute === null || direction === null) {
    return t("seo.report.changeUnavailable");
  }
  if (direction === "unchanged") return t("seo.report.unchanged");
  const sign = absolute > 0 ? "+" : "";
  const pct = percent === null ? "" : ` (${percent > 0 ? "+" : ""}${num(percent, 2)}%)`;
  return t("seo.report.changed")
    .replace("{sign}", sign)
    .replace("{amount}", num(absolute, 4))
    .replace("{pct}", pct);
}

/**
 * Loads the persistent report for a supported item. Unknown items are a real
 * 404; a supported item that has no stored data yet gets an explicit
 * `unavailable` placeholder instead of invented numbers.
 */
export async function getPersistentItemReportPageData(
  kind: ItemReportKind,
  key: string
): Promise<PersistentItemReportPageData> {
  const meta = findItemMeta(kind, key);
  if (!meta) notFound();

  const stored = await loadPersistentItemReport(kind, meta.key);
  return {
    report: stored ?? emptyItemReport(meta),
  };
}

/**
 * Unique title/description and a stable canonical URL per item. The canonical
 * never changes when the report is updated, so search engines see one URL per
 * karat/currency rather than one per day.
 */
export async function buildPersistentItemReportMetadata(
  kind: ItemReportKind,
  key: string
): Promise<Metadata> {
  const { lang, t } = await getServerTranslator();
  const meta = findItemMeta(kind, key);
  if (!meta) {
    return { title: t("seo.report.notFound"), robots: { index: false, follow: false } };
  }

  const report = (await loadPersistentItemReport(kind, meta.key)) ?? emptyItemReport(meta);
  const canonical = toPublicHref(persistentItemReportPath(meta.kind, meta.key));
  const name = lang === "ar" ? meta.name_ar : meta.name_en;
  const nameEn = meta.name_en;
  const shortName = meta.kind === "currency" ? `${name} (${meta.key})` : name;
  const title = t("seo.report.persistentTitle")
    .replace("{name}", shortName)
    .replace("{nameEn}", nameEn);

  const unitKey =
    meta.unit_ar === "قطعة"
      ? "seo.report.unitCoin"
      : meta.unit_ar === "وحدة"
        ? "seo.report.unitUnit"
        : "seo.report.unitGram";

  let description: string;
  if (report.status === "complete" && report.current_value !== null) {
    description = t("seo.report.complete")
      .replace("{name}", shortName)
      .replace("{value}", num(report.current_value, 4))
      .replace("{unit}", t(unitKey))
      .replace("{change}", changePhrase(report, t))
      .replace("{high}", num(report.range?.high, 4))
      .replace("{low}", num(report.range?.low, 4))
      .replace("{samples}", num(report.range?.samples, 0));
  } else {
    description = t("seo.report.unavailable").replace("{name}", shortName);
  }

  return {
    title,
    description,
    alternates: { canonical },
    robots:
      report.status === "complete"
        ? { index: true, follow: true }
        : { index: false, follow: true },
    openGraph: {
      type: "article",
      title,
      description,
      url: `${SITE_URL}${canonical}`,
      siteName: lang === "ar" ? "ذهب" : "Dhahab",
      locale: lang === "ar" ? "ar_EG" : "en_US",
    },
    twitter: {
      card: "summary",
      title,
      description,
    },
  };
}

/** Structured data is emitted only from values the stored report contains. */
export function persistentItemReportJsonLd(data: PersistentItemReportPageData) {
  const { report } = data;
  const url = `${SITE_URL}${toPublicHref(
    persistentItemReportPath(report.kind, report.key)
  )}`;
  const modified = isoDate(report.source_updated_at ?? report.generated_at);
  const name = `تقرير سعر ${report.name_ar}`;

  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebPage",
        "@id": `${url}#report`,
        url,
        name,
        description:
          report.status === "complete" && report.current_value !== null
            ? `آخر سعر مسجّل ${num(report.current_value, 4)} ج.م. ${changePhrase(report)}`
            : `لا توجد قراءة مخزنة حاليًا لـ${report.name_ar}.`,
        inLanguage: "ar-EG",
        isAccessibleForFree: true,
        about: { "@type": "Thing", name: report.name_ar },
        ...(modified ? { dateModified: modified } : {}),
        ...(report.status === "complete" && report.current_value !== null
          ? {
              mainEntity: {
                "@type": "Dataset",
                name,
                description: `سلسلة القراءات المسجلة لـ${report.name_ar} بالجنيه المصري.`,
                temporalCoverage: report.range
                  ? `${report.range.first_at}/${report.range.last_at}`
                  : undefined,
                variableMeasured: `${report.name_ar} (${report.unit_ar})`,
              },
            }
          : {}),
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "الرئيسية", item: SITE_URL },
          { "@type": "ListItem", position: 2, name: "الأخبار", item: `${SITE_URL}${toPublicHref("/news")}` },
          { "@type": "ListItem", position: 3, name: "تقارير الأسعار", item: `${SITE_URL}${toPublicHref("/news/reports")}` },
          { "@type": "ListItem", position: 4, name: report.name_ar, item: url },
        ],
      },
    ],
  };
}
