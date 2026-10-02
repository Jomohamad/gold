import type { Metadata } from "next"
import { TermsContent } from "./terms-content"
import { TERMS_PAGE, resolvePageContentForPage } from "@/lib/page-content"
import { requirePageEnabled } from "@/lib/page-guard"

export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  title: "الشروط والأحكام",
  description:
    "الشروط والأحكام لموقع ذهب: استخدامك للموقع يعني موافقتك على هذه الشروط. نقدّم المعلومات لأغراض إعلامية فقط وليست نصيحة استثمارية.",
  openGraph: {
    title: "الشروط والأحكام | ذهب",
    description:
      "الشروط والأحكام لموقع ذهب: استخدامك للموقع يعني موافقتك على هذه الشروط. نقدّم المعلومات لأغراض إعلامية فقط وليست نصيحة استثمارية.",
    locale: "ar_EG",
  },
}

export default async function TermsPage() {
  await requirePageEnabled("terms")
  const fields = await resolvePageContentForPage(TERMS_PAGE)
  return <TermsContent fields={fields} />
}