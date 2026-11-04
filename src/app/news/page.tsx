import type { Metadata } from "next";
import { requirePageEnabled } from "@/lib/page-guard";
import { getServerTranslator } from "@/lib/server-language";
import NewsContent from "./news-content";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { lang, t } = await getServerTranslator();
  return {
    title: t("seo.news.title"),
    description: t("seo.news.description"),
    openGraph: {
      title: t("seo.news.title"),
      description: t("seo.news.description"),
      locale: lang === "ar" ? "ar_EG" : "en_US",
    },
  };
}

export default async function NewsPage() {
  await requirePageEnabled("news");
  return <NewsContent />;
}
