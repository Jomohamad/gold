import type { Metadata } from "next"
import { TermsContent } from "./terms-content"
import { TERMS_PAGE, resolvePageContentForPage } from "@/lib/page-content"
import { requirePageEnabled } from "@/lib/page-guard"
import { getServerTranslator } from "@/lib/server-language"

export const dynamic = "force-dynamic"

export async function generateMetadata(): Promise<Metadata> {
  const { lang, t } = await getServerTranslator()
  const title = t("seo.terms.title")
  const description = t("seo.terms.description")
  return {
    title,
    description,
    openGraph: {
      title,
      description,
      locale: lang === "ar" ? "ar_EG" : "en_US",
    },
  }
}

export default async function TermsPage() {
  await requirePageEnabled("terms")
  const fields = await resolvePageContentForPage(TERMS_PAGE)
  return <TermsContent fields={fields} />
}