import type { Metadata } from "next"
import { PrivacyContent } from "./privacy-content"
import { PRIVACY_PAGE, resolvePageContentForPage } from "@/lib/page-content"
import { requirePageEnabled } from "@/lib/page-guard"

// Rendered per request so saved policy edits appear immediately and the legal
// copy is present in the HTML for crawlers.
export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  title: "سياسة الخصوصية",
  description:
    "سياسة الخصوصية لموقع ذهب - كيفية جمع بياناتك واستخدامها. نحترم خصوصيتك ونحمي بياناتك الشخصية بأقصى جهد ممكن.",
  openGraph: {
    title: "سياسة الخصوصية | ذهب",
    description:
      "سياسة الخصوصية لموقع ذهب - كيفية جمع بياناتك واستخدامها. نحترم خصوصيتك ونحمي بياناتك الشخصية بأقصى جهد ممكن.",
    locale: "ar_EG",
  },
}

export default async function PrivacyPage() {
  await requirePageEnabled("privacy")
  const fields = await resolvePageContentForPage(PRIVACY_PAGE)
  return <PrivacyContent fields={fields} />
}