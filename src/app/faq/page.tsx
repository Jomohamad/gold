import type { Metadata } from "next"
import { FaqContent } from "./faq-content"

export const metadata: Metadata = {
  title: "الأسئلة الشائعة",
  description:
    "إجابات على الأسئلة الشائعة حول أسعار الذهب في مصر، العيارات، الشراء والبيع، والاستثمار في الذهب.",
  openGraph: {
    title: "الأسئلة الشائعة | ذهب",
    description:
      "إجابات على الأسئلة الشائعة حول أسعار الذهب في مصر، العيارات، الشراء والبيع.",
    locale: "ar_EG",
  },
}

export default function FaqPage() {
  return <FaqContent />
}
