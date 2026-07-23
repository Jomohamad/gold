import type { Metadata } from "next"
import { PrivacyContent } from "./privacy-content"

export const metadata: Metadata = {
  title: "سياسة الخصوصية",
  description:
    "سياسة الخصوصية لموقع ذهب - كيف نجمع ونستخدم ونحمي معلوماتك الشخصية.",
  openGraph: {
    title: "سياسة الخصوصية | ذهب",
    description:
      "سياسة الخصوصية لموقع ذهب - كيف نجمع ونستخدم ونحمي معلوماتك الشخصية.",
    locale: "ar_EG",
  },
}

export default function PrivacyPage() {
  return <PrivacyContent />
}
