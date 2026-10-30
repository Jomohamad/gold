import type { Metadata } from "next";
import { requirePageEnabled } from "@/lib/page-guard";
import {
  buildItemReportMetadata,
  getItemReportPageData,
} from "@/lib/item-report-page";
import { ItemReportRoute } from "@/components/reports/item-report-route";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ code: string; date: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { code, date } = await params;
  return buildItemReportMetadata("currency", code, date);
}

export default async function CurrencyItemReportPage({ params }: Props) {
  await requirePageEnabled("news");
  const { code, date } = await params;
  const data = await getItemReportPageData("currency", code, date);
  return <ItemReportRoute data={data} />;
}
