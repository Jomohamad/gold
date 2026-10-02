import type { Metadata } from "next";
import { getStoresData } from "@/lib/store-data";
import { requirePageEnabled } from "@/lib/page-guard";
import StoreContent from "./store-content";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "المتجر",
  description: "متجر الذهب - محلات ذهب موثوقة ومنتجاتها.",
};

export default async function StorePage() {
  await requirePageEnabled("store");
  const stores = await getStoresData();
  return <StoreContent stores={stores} />;
}