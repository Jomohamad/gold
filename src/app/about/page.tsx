import type { Metadata } from "next"
import { AboutContent } from "./about-content"
import { ABOUT_PAGE, resolvePageContentForPage } from "@/lib/page-content"
import { requirePageEnabled } from "@/lib/page-guard"

export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  title: "من نحن",
  description:
    "منصة ذهب موقع informational لتابع أسعار الذهب في مصر بمصدر معلن وسجل فعلي قابل للتحقق. مشروع مستقل وغير تابع لأي جهة رسمية.",
  openGraph: {
    title: "من نحن | ذهب",
    description:
      "منصة ذهب موقع informational لتابع أسعار الذهب في مصر بمصدر معلن وسجل فعلي قابل للتحقق. مشروع مستقل وغير تابع لأي جهة رسمية.",
    locale: "ar_EG",
  },
}

export default async function AboutPage() {
  await requirePageEnabled("about")
  const fields = await resolvePageContentForPage(ABOUT_PAGE)
  return <AboutContent fields={fields} />
}