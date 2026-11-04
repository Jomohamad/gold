import type { Metadata } from "next";
import AdvertisementsContent from "./advertisements-content";
import { getServerTranslator } from "@/lib/server-language";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getServerTranslator();
  return {
    title: t("seo.advertisements.title"),
    description: t("seo.advertisements.description"),
  };
}

export default function AdvertisementsPage() {
  return <AdvertisementsContent />;
}