import type { Metadata } from "next";
import { CURRENCIES } from "@/types";
import { requirePageEnabled } from "@/lib/page-guard";
import { latestItemReportDate } from "@/lib/item-reports";
import CurrencyDetailClient from "./currency-detail-client";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ code: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { code } = await params;
  const entry = CURRENCIES.find(
    (c) => c.code.toLowerCase() === decodeURIComponent(code).toLowerCase()
  );
  if (!entry) return { title: "العملة غير موجودة" };
  return {
    title: `${entry.name_ar} (${entry.code})`,
    description: `سعر صرف ${entry.name_ar} (${entry.code}) الحالي وتطوره عبر الزمن، مع مقارنة بباقي العملات المدعومة على الموقع.`,
  };
}

export default async function CurrencyDetailPage({ params }: Props) {
  await requirePageEnabled("currency");
  const { code } = await params;
  const entry =
    CURRENCIES.find((c) => c.code.toLowerCase() === decodeURIComponent(code).toLowerCase()) ??
    null;
  const latestReportDate = entry
    ? await latestItemReportDate("currency", entry.code)
    : null;
  return <CurrencyDetailClient entry={entry} latestReportDate={latestReportDate} />;
}
