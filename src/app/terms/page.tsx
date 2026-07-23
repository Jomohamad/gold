import type { Metadata } from "next"
import { TermsContent } from "./terms-content"

export const metadata: Metadata = {
  title: "الشروط والأحكام",
  description:
    "الشروط والأحكام الخاصة باستخدام موقع ذهب لأسعار الذهب في مصر.",
  openGraph: {
    title: "الشروط والأحكام | ذهب",
    description:
      "الشروط والأحكام الخاصة باستخدام موقع ذهب لأسعار الذهب في مصر.",
    locale: "ar_EG",
  },
}

export default function TermsPage() {
  return <TermsContent />
}
