import type { Metadata } from "next";
import { requirePageEnabled } from "@/lib/page-guard";
import NewsContent from "./news-content";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "أخبار الذهب | Gold News",
  description: "أحدث أخبار وتحليلات سوق الذهب في مصر والعالم",
};

export default async function NewsPage() {
  await requirePageEnabled("news");
  return <NewsContent />;
}
