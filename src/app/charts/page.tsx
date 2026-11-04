import type { Metadata } from "next";
import ChartsPageClient from "./charts-client";
import { requirePageEnabled } from "@/lib/page-guard";
import { getServerTranslator } from "@/lib/server-language";
import { AdminManageLink } from "@/components/admin/AdminManageLink";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { lang, t } = await getServerTranslator();
  return {
    title: t("seo.charts.title"),
    description: t("seo.charts.description"),
    openGraph: {
      title: t("seo.charts.title"),
      description: t("seo.charts.description"),
      locale: lang === "ar" ? "ar_EG" : "en_US",
    },
  };
}

export default async function ChartsPage() {
  await requirePageEnabled("charts");
  return (
    <>
      <ChartsPageClient />
      <AdminManageLink href="/admin/market" />
    </>
  );
}
