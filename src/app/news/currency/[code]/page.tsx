import type { Metadata } from "next";
import { requirePageEnabled } from "@/lib/page-guard";
import {
  buildPersistentItemReportMetadata,
  getPersistentItemReportPageData,
} from "@/lib/persistent-item-report-page";
import { PersistentItemReportRoute } from "@/components/reports/persistent-item-report-route";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ code: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { code } = await params;
  return buildPersistentItemReportMetadata("currency", code);
}

export default async function CurrencyPersistentReportPage({ params }: Props) {
  await requirePageEnabled("news");
  const { code } = await params;
  const data = await getPersistentItemReportPageData("currency", code);
  return <PersistentItemReportRoute data={data} />;
}
