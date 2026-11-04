import type { Metadata } from "next";
import CurrencyPageClient from "./currency-client";
import { requirePageEnabled } from "@/lib/page-guard";
import { getServerTranslator } from "@/lib/server-language";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { lang, t } = await getServerTranslator();
  return {
    title: t("seo.currency.title"),
    description: t("seo.currency.description"),
    openGraph: {
      title: t("seo.currency.title"),
      description: t("seo.currency.description"),
      locale: lang === "ar" ? "ar_EG" : "en_US",
    },
  };
}

export default async function CurrencyPage() {
  await requirePageEnabled("currency");
  return <CurrencyPageClient />;
}
