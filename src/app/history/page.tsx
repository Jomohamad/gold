import type { Metadata } from "next";
import HistoryContent from "./history-content";
import { requirePageEnabled } from "@/lib/page-guard";
import { getServerTranslator } from "@/lib/server-language";
import { AdminManageLink } from "@/components/admin/AdminManageLink";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { lang, t } = await getServerTranslator();
  return {
    title: t("seo.history.title"),
    description: t("seo.history.description"),
    openGraph: {
      title: t("seo.history.title"),
      description: t("seo.history.description"),
      locale: lang === "ar" ? "ar_EG" : "en_US",
    },
  };
}

export default async function HistoryPage() {
  await requirePageEnabled("history");
  return (
    <>
      <HistoryContent />
      <AdminManageLink href="/admin/market" />
    </>
  );
}
