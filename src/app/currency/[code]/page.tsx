import type { Metadata } from "next";
import { CURRENCIES } from "@/types";
import { requirePageEnabled } from "@/lib/page-guard";
import { getServerTranslator } from "@/lib/server-language";
import CurrencyDetailClient from "./currency-detail-client";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ code: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { code } = await params;
  const { lang, t } = await getServerTranslator();
  const entry = CURRENCIES.find(
    (c) => c.code.toLowerCase() === decodeURIComponent(code).toLowerCase()
  );
  if (!entry) return { title: t("seo.currencyDetail.notFound") };
  const name = lang === "ar" ? entry.name_ar : entry.name_en;
  const title = `${name} (${entry.code})`;
  const description = t("seo.currencyDetail.description")
    .replace("{name}", name)
    .replace("{code}", entry.code);
  return {
    title,
    description,
    openGraph: {
      title,
      description,
      locale: lang === "ar" ? "ar_EG" : "en_US",
    },
  };
}

export default async function CurrencyDetailPage({ params }: Props) {
  await requirePageEnabled("currency");
  const { code } = await params;
  const entry =
    CURRENCIES.find((c) => c.code.toLowerCase() === decodeURIComponent(code).toLowerCase()) ??
    null;
  return <CurrencyDetailClient entry={entry} />;
}
