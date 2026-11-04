import type { Metadata } from "next";
import { requirePageEnabled } from "@/lib/page-guard";
import {
  buildPersistentItemReportMetadata,
  getPersistentItemReportPageData,
} from "@/lib/persistent-item-report-page";
import { PersistentItemReportRoute } from "@/components/reports/persistent-item-report-route";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ karat: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { karat } = await params;
  return buildPersistentItemReportMetadata("gold", karat);
}

export default async function GoldPersistentReportPage({ params }: Props) {
  await requirePageEnabled("news");
  const { karat } = await params;
  const data = await getPersistentItemReportPageData("gold", karat);
  return <PersistentItemReportRoute data={data} />;
}
