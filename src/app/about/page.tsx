import type { Metadata } from "next"
import { AboutContent } from "./about-content"
import { ABOUT_PAGE, resolvePageContentForPage } from "@/lib/page-content"
import { requirePageEnabled } from "@/lib/page-guard"
import { getServerTranslator } from "@/lib/server-language"

export const dynamic = "force-dynamic"

export async function generateMetadata(): Promise<Metadata> {
  const { lang, t } = await getServerTranslator()
  const title = t("seo.about.title")
  const description = t("seo.about.description")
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

export default async function AboutPage() {
  await requirePageEnabled("about")
  const fields = await resolvePageContentForPage(ABOUT_PAGE)
  return <AboutContent fields={fields} />
}