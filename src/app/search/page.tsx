import type { Metadata } from "next";
import { Suspense } from "react";
import SearchContent from "./search-content";
import { requirePageEnabled } from "@/lib/page-guard";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "بحث | Search",
  description: "ابحث عن أسعار الذهب والعملات والمصنّعين والأخبار في السوق المصري",
  robots: { index: false, follow: true },
};

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string | string[] }>;
}) {
  await requirePageEnabled("search");
  const params = await searchParams;
  const initialQuery = typeof params.q === "string" ? params.q : "";
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-4xl px-4 py-16 text-center text-sm text-muted-foreground">
          جاري التحميل…
        </div>
      }
    >
      <SearchContent key={initialQuery} initialQuery={initialQuery} />
    </Suspense>
  );
}
