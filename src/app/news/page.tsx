import type { Metadata } from "next";
import NewsContent from "./news-content";

export const metadata: Metadata = {
  title: "أخبار الذهب | Gold News",
  description: "أحدث أخبار وتحليلات سوق الذهب في مصر والعالم",
};

export default function NewsPage() {
  return <NewsContent />;
}
