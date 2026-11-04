import type { Metadata } from "next"
import { PrivacyContent } from "./privacy-content"
import { PRIVACY_PAGE, resolvePageContentForPage } from "@/lib/page-content"
import { requirePageEnabled } from "@/lib/page-guard"
import { getServerTranslator } from "@/lib/server-language"

// Rendered per request so saved policy edits appear immediately and the legal
// copy is present in the HTML for crawlers.
export const dynamic = "force-dynamic"

export async function generateMetadata(): Promise<Metadata> {
  const { lang, t } = await getServerTranslator()
  const title = t("seo.privacy.title")
  const description = t("seo.privacy.description")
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

export default async function PrivacyPage() {
  await requirePageEnabled("privacy")
  const fields = await resolvePageContentForPage(PRIVACY_PAGE)
  return <PrivacyContent fields={fields} />
}