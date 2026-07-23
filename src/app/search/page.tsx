import type { Metadata } from "next";
import SearchContent from "./search-content";

export const metadata: Metadata = {
  title: "بحث | Search",
  description: "ابحث عن أسعار الذهب في السوق المصري",
};

export default function SearchPage() {
  return <SearchContent />;
}
