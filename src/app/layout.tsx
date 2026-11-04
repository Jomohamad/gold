import type { Metadata } from "next"
import localFont from "next/font/local"
import { Providers } from "@/components/providers"
import { SiteShell } from "@/components/layout/SiteShell"
import { initialPublicTokens } from "@/lib/url-obfuscation-server"
import "./globals.css"

/**
 * Tokens for the main navigation/footer, baked at build time and handed to the
 * client rewriter so those links are opaque in the server HTML as well. Tokens
 * are deterministic for a given secret, so browser and server agree.
 */
const INITIAL_PUBLIC_TOKENS = initialPublicTokens()

// Arabic UI Display Black is the single typeface for the whole site.
// next/font/local self-hosts the supplied OTF, fingerprints the URL and
// preloads it from the root layout, so no request reaches a font CDN and the
// same file is reused instead of being loaded once per component.
const arabicUI = localFont({
  src: "../../public/fonts/ArabicUIDisplayBlack.otf",
  weight: "900",
  style: "normal",
  variable: "--font-arabic-ui",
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
    <html lang="ar" dir="rtl" className={arabicUI.variable} suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var l=localStorage.getItem('lang');if(l!=='en'&&l!=='ar'){var m=document.cookie.match(/(?:^|;\\s*)lang=(ar|en)(?:;|$)/);l=m?m[1]:null;}if(l==='en'||l==='ar'){document.documentElement.lang=l;document.documentElement.dir=l==='en'?'ltr':'rtl';document.cookie='lang='+l+'; path=/; max-age=31536000; SameSite=Lax';}var t=localStorage.getItem('theme');if(t==='dark'){document.documentElement.classList.add('dark');}else{document.documentElement.classList.remove('dark');}}catch(e){}})()`,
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
        <Providers initialTokens={INITIAL_PUBLIC_TOKENS}>
          <SiteShell>{children}</SiteShell>
        </Providers>
      </body>
    </html>
  )
}
