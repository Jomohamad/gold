import type { Metadata } from "next"
import { Suspense } from "react"
import { Cairo } from "next/font/google"
import { Providers } from "@/components/providers"
import { SiteShell } from "@/components/layout/SiteShell"
import { AnalyticsTracker } from "@/components/analytics-tracker"
import "./globals.css"

const cairo = Cairo({
  variable: "--font-sans",
  subsets: ["arabic", "latin"],
  display: "swap",
  weight: ["300", "400", "500", "600", "700", "800", "900"],
})

export const metadata: Metadata = {
  metadataBase: new URL("https://egoldlive.com"),
  title: {
    default: "ذهب | أسعار الذهب في مصر لحظة بلحظة",
    template: "%s | ذهب",
  },
  description:
    "تابع أسعار الذهب في مصر بشكل لحظي - عيار 18، 21، 24. أسعار الشراء والبيع، مقارنات، حاسبات، وأخبار سوق الذهب.",
  keywords: [
    "أسعار الذهب",
    "ذهب مصر",
    "عيار 21",
    "عيار 18",
    "عيار 24",
    "سوق الذهب",
    "price of gold",
    "gold prices egypt",
  ],
  openGraph: {
    type: "website",
    locale: "ar_EG",
    siteName: "ذهب",
    title: "ذهب | أسعار الذهب في مصر لحظة بلحظة",
    description:
      "تابع أسعار الذهب في مصر بشكل لحظي - عيار 18، 21، 24. أسعار الشراء والبيع، مقارنات، حاسبات، وأخبار سوق الذهب.",
    images: [
      {
        url: "/og-image.png",
        width: 1200,
        height: 630,
        alt: "ذهب - أسعار الذهب في مصر",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "ذهب | أسعار الذهب في مصر لحظة بلحظة",
    description:
      "تابع أسعار الذهب في مصر بشكل لحظي - عيار 18، 21، 24.",
    images: ["/og-image.png"],
  },
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="ar" dir="rtl" className={`${cairo.variable} dark`} suppressHydrationWarning>
      <head>
        <link rel="icon" href="/favicon.ico" sizes="any" />
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var l=localStorage.getItem('lang');if(l==='en'){document.documentElement.lang='en';document.documentElement.dir='ltr';}else if(l==='ar'){document.documentElement.lang='ar';document.documentElement.dir='rtl';}}catch(e){}})()`,
          }}
        />
        <script
          async
          src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-3541025583422325"
          crossOrigin="anonymous"
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              "@context": "https://schema.org",
              "@graph": [
                {
                  "@type": "WebSite",
                  "@id": "https://egoldlive.com/#website",
                  url: "https://egoldlive.com/",
                  name: "ذهب",
                  alternateName: "Gold Live Egypt",
                  inLanguage: "ar",
                  publisher: { "@id": "https://egoldlive.com/#organization" },
                },
                {
                  "@type": "Organization",
                  "@id": "https://egoldlive.com/#organization",
                  name: "ذهب",
                  url: "https://egoldlive.com/",
                  logo: {
                    "@type": "ImageObject",
                    url: "https://egoldlive.com/favicon.ico",
                  },
                },
              ],
            }),
          }}
        />
      </head>
      <body className="min-h-screen bg-background font-sans antialiased">
        <Providers>
          <Suspense fallback={null}>
            <AnalyticsTracker />
          </Suspense>
          <SiteShell>{children}</SiteShell>
        </Providers>
      </body>
    </html>
  )
}
