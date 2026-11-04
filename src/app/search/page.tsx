import type { Metadata } from "next";
import { Suspense } from "react";
import SearchContent from "./search-content";
import { requirePageEnabled } from "@/lib/page-guard";
import { getServerTranslator } from "@/lib/server-language";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getServerTranslator();
  return {
    title: t("search.title"),
    description: t("search.metaDescription"),
    robots: { index: false, follow: true },
  };
}

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string | string[] }>;
}) {
  await requirePageEnabled("search");
  const { t } = await getServerTranslator();
  const params = await searchParams;
  const initialQuery = typeof params.q === "string" ? params.q : "";
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-4xl px-4 py-16 text-center text-sm text-muted-foreground">
          {t("search.loading")}
        </div>
      }
    >
      <SearchContent key={initialQuery} initialQuery={initialQuery} />
    </Suspense>
  );
}
