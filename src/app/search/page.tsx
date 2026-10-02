import type { Metadata } from "next";
import SearchContent from "./search-content";
import { requirePageEnabled } from "@/lib/page-guard";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "بحث | Search",
  description: "ابحث عن أسعار الذهب في السوق المصري",
};

export default async function SearchPage() {
  await requirePageEnabled("search");
  return <SearchContent />;
}
