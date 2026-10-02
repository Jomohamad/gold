import type { Metadata } from "next";
import { requirePageEnabled } from "@/lib/page-guard";
import { FaqContent } from "./faq-content";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "الأسئلة الشائعة",
  description:
    "إجابات تفصيلية حول أسعار الذهب في مصر، تحديث الأسعار، الرسوم البيانية، الحاسبات، العملات، المتجر، الحسابات، الخصوصية والتواصل.",
  openGraph: {
    title: "الأسئلة الشائعة | ذهب",
    description:
      "إجابات تفصيلية حول أسعار الذهب في مصر، تحديث الأسعار، الرسوم البيانية، الحاسبات، العملات، المتجر، الحسابات، الخصوصية والتواصل.",
    locale: "ar_EG",
  },
};

export default async function FaqPage() {
  await requirePageEnabled("faq");
  return <FaqContent />;
}
