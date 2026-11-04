import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getStoresData } from "@/lib/store-data";
import { requirePageEnabled } from "@/lib/page-guard";
import { getServerTranslator } from "@/lib/server-language";
import StoreDetailContent from "./store-detail-content";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const stores = await getStoresData(Number(id));
  const store = stores[0];
  const { lang, t } = await getServerTranslator();
  if (!store) return { title: t("seo.store.notFound") };
  const name =
    (lang === "ar" ? store.name_ar || store.name_en : store.name_en || store.name_ar) ??
    t("seo.store.title");
  return { title: name };
}

export default async function StoreDetailPage({ params }: Props) {
  await requirePageEnabled("store");
  const { id } = await params;
  const numId = Number(id);
  if (!Number.isInteger(numId) || numId <= 0) notFound();

  const stores = await getStoresData(numId);
  const store = stores[0];
  if (!store) notFound();

  return <StoreDetailContent store={store} />;
}