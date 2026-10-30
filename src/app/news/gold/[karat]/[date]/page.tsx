import type { Metadata } from "next";
import { requirePageEnabled } from "@/lib/page-guard";
import {
  buildItemReportMetadata,
  getItemReportPageData,
} from "@/lib/item-report-page";
import { ItemReportRoute } from "@/components/reports/item-report-route";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ karat: string; date: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { karat, date } = await params;
  return buildItemReportMetadata("gold", karat, date);
}

export default async function GoldItemReportPage({ params }: Props) {
  await requirePageEnabled("news");
  const { karat, date } = await params;
  const data = await getItemReportPageData("gold", karat, date);
  return <ItemReportRoute data={data} />;
}
