import type { Metadata } from "next";
import CompareContent from "./compare-content";
import { requirePageEnabled } from "@/lib/page-guard";
import { getServerTranslator } from "@/lib/server-language";
import { toPublicHref } from "@/lib/url-obfuscation";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { lang, t } = await getServerTranslator();
  return {
    title: t("seo.compare.title"),
    description: t("seo.compare.description"),
    alternates: { canonical: toPublicHref("/compare") },
    openGraph: {
      title: t("seo.compare.title"),
      description: t("seo.compare.description"),
      locale: lang === "ar" ? "ar_EG" : "en_US",
    },
  };
}

export default async function ComparePage() {
  await requirePageEnabled("compare");
  return <CompareContent />;
}
