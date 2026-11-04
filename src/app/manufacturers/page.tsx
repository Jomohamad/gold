import type { Metadata } from "next";
import { requirePageEnabled } from "@/lib/page-guard";
import { getServerTranslator } from "@/lib/server-language";
import ManufacturersPageContent from "./manufacturers-page-content";

export async function generateMetadata(): Promise<Metadata> {
  const { lang, t } = await getServerTranslator();
  return {
    title: t("seo.manufacturers.title"),
    description: t("seo.manufacturers.description"),
    openGraph: {
      title: t("seo.manufacturers.title"),
      description: t("seo.manufacturers.description"),
      locale: lang === "ar" ? "ar_EG" : "en_US",
    },
  };
}

export default async function ManufacturersPage() {
  await requirePageEnabled("manufacturers");
  return <ManufacturersPageContent />;
}
