import type { Metadata } from "next";
import { requirePageEnabled } from "@/lib/page-guard";
import { getServerTranslator } from "@/lib/server-language";
import { FaqContent } from "./faq-content";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { lang, t } = await getServerTranslator();
  const title = t("seo.faq.title");
  const description = t("seo.faq.description");
  return {
    title,
    description,
    openGraph: {
      title,
      description,
      locale: lang === "ar" ? "ar_EG" : "en_US",
    },
  };
}

export default async function FaqPage() {
  await requirePageEnabled("faq");
  return <FaqContent />;
}
