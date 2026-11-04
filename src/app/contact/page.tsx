import type { Metadata } from "next"
import { ContactContent } from "./contact-content"
import { CONTACT_PAGE, resolvePageContentForPage } from "@/lib/page-content"
import { requirePageEnabled } from "@/lib/page-guard"
import { getServerTranslator } from "@/lib/server-language"

export const dynamic = "force-dynamic"

export async function generateMetadata(): Promise<Metadata> {
  const { lang, t } = await getServerTranslator()
  const title = t("seo.contact.title")
  const description = t("seo.contact.description")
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

export default async function ContactPage() {
  await requirePageEnabled("contact")
  const fields = await resolvePageContentForPage(CONTACT_PAGE)
  return <ContactContent fields={fields} />
}