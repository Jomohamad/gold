import type { Metadata } from "next"
import { AboutContent } from "./about-content"

export const metadata: Metadata = {
  title: "من نحن",
  description:
    "تعرف على ذهب - منصتك الموثوقة لأسعار الذهب في مصر لحظة بلحظة. مهمتنا ورؤيتنا وميزاتنا.",
  openGraph: {
    title: "من نحن | ذهب",
    description:
      "تعرف على ذهب - منصتك الموثوقة لأسعار الذهب في مصر لحظة بلحظة.",
    locale: "ar_EG",
  },
}

export default function AboutPage() {
  return <AboutContent />
}
