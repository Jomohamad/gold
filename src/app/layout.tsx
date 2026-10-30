import type { Metadata } from "next"
import { Cairo } from "next/font/google"
import { Providers } from "@/components/providers"
import { SiteShell } from "@/components/layout/SiteShell"
import "./globals.css"

// Cairo stays as the Arabic fallback for devices without a suitable system
// Arabic face. The primary UI stack is the platform system font (see
// globals.css), so the site follows Apple/Windows/Android typography instead of
// shipping a single web font for every script. SF Pro is never redistributed:
// `-apple-system` resolves to the font already installed on Apple devices.
const cairo = Cairo({
  variable: "--font-cairo",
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
        {/* AdSense is injected from ConsentScripts only after the visitor grants
            marketing consent. Loading it here would run a non-essential tracker
            before any choice is made. */}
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
          <SiteShell>{children}</SiteShell>
        </Providers>
      </body>
    </html>
  )
}
