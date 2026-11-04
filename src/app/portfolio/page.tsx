import type { Metadata } from "next";
import { requirePageEnabled } from "@/lib/page-guard";
import { getServerTranslator } from "@/lib/server-language";
import PortfolioPageContent from "./portfolio-page-content";

export async function generateMetadata(): Promise<Metadata> {
  const { lang, t } = await getServerTranslator();
  return {
    title: t("seo.portfolio.title"),
    description: t("seo.portfolio.description"),
    openGraph: {
      title: t("seo.portfolio.title"),
      description: t("seo.portfolio.description"),
      locale: lang === "ar" ? "ar_EG" : "en_US",
    },
  };
}

export default async function PortfolioPage() {
  await requirePageEnabled("portfolio");
  return <PortfolioPageContent />;
}
