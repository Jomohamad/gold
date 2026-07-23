import type { Metadata } from "next"
import { ContactContent } from "./contact-content"

export const metadata: Metadata = {
  title: "تواصل معنا",
  description:
    "تواصل مع فريق ذهب - نحن هنا للإجابة على استفساراتك ومساعدتك في أي وقت.",
  openGraph: {
    title: "تواصل معنا | ذهب",
    description:
      "تواصل مع فريق ذهب - نحن هنا للإجابة على استفساراتك ومساعدتك في أي وقت.",
    locale: "ar_EG",
  },
}

export default function ContactPage() {
  return <ContactContent />
}
