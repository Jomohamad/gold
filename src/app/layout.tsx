import type { Metadata } from "next"
import { Cairo } from "next/font/google"
import { Providers } from "@/components/providers"
import { Navbar } from "@/components/layout/Navbar"
import { PriceTicker } from "@/components/layout/PriceTicker"
import { Footer } from "@/components/layout/Footer"
import { ScrollToTop } from "@/components/layout/ScrollToTop"
import { RefreshButton } from "@/components/layout/RefreshButton"
import { PriceAlertWatcher } from "@/components/layout/PriceAlertWatcher"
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
      </head>
      <body className="min-h-screen bg-background font-sans antialiased">
        <Providers>
          <div className="flex min-h-screen flex-col">
            <PriceTicker />
            <Navbar />
            <main className="flex-1">{children}</main>
            <Footer />
            <ScrollToTop />
            <RefreshButton />
            <PriceAlertWatcher />
          </div>
        </Providers>
      </body>
    </html>
  )
}
