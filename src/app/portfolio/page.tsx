import type { Metadata } from "next";
import { requirePageEnabled } from "@/lib/page-guard";
import PortfolioPageContent from "./portfolio-page-content";

export const metadata: Metadata = {
  title: "محفظتي | ذهب",
  description:
    "تتبّع مشترياتك من الذهب واحسب قيمتها الحالية بالأسعار الحية، مع تفصيل وزن الذهب الخالص وتكلفة الشراء والربح أو الخسارة التقديرية.",
};

export default async function PortfolioPage() {
  await requirePageEnabled("portfolio");
  return <PortfolioPageContent />;
}
