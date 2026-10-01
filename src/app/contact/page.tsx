import type { Metadata } from "next"
import { ContactContent } from "./contact-content"
import { CONTACT_PAGE, resolvePageContentForPage } from "@/lib/page-content"

export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  title: "تواصل معنا",
  description:
    "تواصل معنا لأي استفسار أو ملاحظة. نرد قريباً على رسالتك عبر البريد الإلكتروني أو عبرchannels التواصل الرسمية.",
  openGraph: {
    title: "تواصل معنا | ذهب",
    description:
      "تواصل معنا لأي استفسار أو ملاحظة. نرد قريباً على رسالتك عبر البريد الإلكتروني أو عبرchannels التواصل الرسمية.",
    locale: "ar_EG",
  },
}

export default async function ContactPage() {
  const fields = await resolvePageContentForPage(CONTACT_PAGE)
  return <ContactContent fields={fields} />
}