import type { Metadata } from "next";
import { getStoresData } from "@/lib/store-data";
import { requirePageEnabled } from "@/lib/page-guard";
import { getServerTranslator } from "@/lib/server-language";
import StoreContent from "./store-content";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { lang, t } = await getServerTranslator();
  return {
    title: t("seo.store.title"),
    description: t("seo.store.description"),
    openGraph: {
      title: t("seo.store.title"),
      description: t("seo.store.description"),
      locale: lang === "ar" ? "ar_EG" : "en_US",
    },
  };
}

export default async function StorePage() {
  await requirePageEnabled("store");
  const stores = await getStoresData();
  return <StoreContent stores={stores} />;
}