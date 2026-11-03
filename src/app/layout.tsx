import type { Metadata } from "next"
import { Inter, Noto_Sans_Arabic } from "next/font/google"
import { Providers } from "@/components/providers"
import { SiteShell } from "@/components/layout/SiteShell"
import "./globals.css"

// Apple's SF Pro and SF Arabic are proprietary: they may not be bundled,
// self-hosted or redistributed. The site therefore pairs two web-licensed
// faces chosen to mirror their role and proportions (both SIL OFL 1.1):
//   - Inter        for Latin script (neo-grotesque, SF Pro-like metrics)
//   - Noto Sans Arabic for Arabic script (neutral humanist, variable weight)
// next/font self-hosts both woff2 files on the same origin and only the
// `latin` / `arabic` subsets are loaded.
const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
})

const notoArabic = Noto_Sans_Arabic({
  variable: "--font-noto-arabic",
  subsets: ["arabic"],
  display: "swap",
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
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/icons/icon-192.png", type: "image/png", sizes: "192x192" },
      { url: "/icons/icon-512.png", type: "image/png", sizes: "512x512" },
    ],
    apple: [
      {
        url: "/icons/apple-touch-icon.png",
        sizes: "180x180",
        type: "image/png",
      },
    ],
    shortcut: ["/favicon.ico"],
  },
  manifest: "/site.webmanifest",
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="ar" dir="rtl" className={`${inter.variable} ${notoArabic.variable}`} suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var l=localStorage.getItem('lang');if(l==='en'){document.documentElement.lang='en';document.documentElement.dir='ltr';}else if(l==='ar'){document.documentElement.lang='ar';document.documentElement.dir='rtl';}var t=localStorage.getItem('theme');if(t==='dark'){document.documentElement.classList.add('dark');}else{document.documentElement.classList.remove('dark');}}catch(e){}})()`,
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
                    url: "https://egoldlive.com/icons/icon-512.png",
                    width: 512,
                    height: 512,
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
