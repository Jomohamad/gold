"use client"

import { useEffect, useMemo, useRef } from "react"
import { usePathname } from "next/navigation"
import { useGoldPrices } from "@/hooks/use-gold"
import { useLanguage } from "@/contexts/language-context"
import { Navbar } from "@/components/layout/Navbar"
import { PriceTicker } from "@/components/layout/PriceTicker"
import { AnnouncementBar } from "@/components/layout/AnnouncementBar"
import { Footer } from "@/components/layout/Footer"
import { ScrollToTop } from "@/components/layout/ScrollToTop"
import { RefreshButton } from "@/components/layout/RefreshButton"
import { PriceAlertWatcher } from "@/components/layout/PriceAlertWatcher"
import { isMaintenanceActive } from "@/lib/settings-utils"

export function SiteShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const isAdmin = pathname.startsWith("/admin")

  if (isAdmin) {
    return <div className="min-h-screen bg-background">{children}</div>
  }

  return <PublicSite>{children}</PublicSite>
}

function PublicSite({ children }: { children: React.ReactNode }) {
  const { data } = useGoldPrices()
  const settings = useMemo(() => data?.settings ?? {}, [data?.settings])
  const { lang, setLang } = useLanguage()
  const langAppliedRef = useRef(false)

  useEffect(() => {
    if (settings.site_title) {
      document.title = settings.site_title
    }
    let meta: HTMLMetaElement | null = document.querySelector('meta[name="description"]')
    if (settings.site_description) {
      if (!meta) {
        meta = document.createElement("meta")
        meta.name = "description"
        document.head.appendChild(meta)
      }
      meta.content = settings.site_description
    }
  }, [settings.site_title, settings.site_description])

  useEffect(() => {
    let existing: HTMLMetaElement | null = document.querySelector('meta[name="robots"]')
    if (settings.robots_noindex === "1") {
      if (!existing) {
        existing = document.createElement("meta")
        existing.name = "robots"
        document.head.appendChild(existing)
      }
      existing.content = "noindex, nofollow"
    } else if (existing) {
      existing.remove()
    }
  }, [settings.robots_noindex])

  useEffect(() => {
    if (!settings.favicon_url) return
    let link = document.querySelector<HTMLLinkElement>('link[rel="icon"]')
    if (!link) {
      link = document.createElement("link")
      link.rel = "icon"
      document.head.appendChild(link)
    }
    link.href = settings.favicon_url
  }, [settings.favicon_url])

  useEffect(() => {
    if (langAppliedRef.current) return
    const defaultLang = settings.default_language
    if (defaultLang !== "ar" && defaultLang !== "en") return
    if (typeof window !== "undefined" && localStorage.getItem("lang")) return
    langAppliedRef.current = true
    setLang(defaultLang)
  }, [settings.default_language, setLang])

  const maintenanceOn = isMaintenanceActive(settings)

  return (
    <div className="flex min-h-screen flex-col">
      <PriceTicker />
      <AnnouncementBar />
      <Navbar />
      <main className="flex-1">{children}</main>
      <Footer />
      <ScrollToTop />
      <RefreshButton />
      <PriceAlertWatcher />

      {maintenanceOn && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-background">
          <div className="mx-auto max-w-md px-6 text-center">
            <h1 className="text-2xl font-bold text-foreground">
              {settings.maintenance_message || "We are currently performing maintenance."}
            </h1>
            <p className="mt-2 text-sm text-muted-foreground">
              {lang === "ar"
                ? "يرجى المحاولة مرة أخرى لاحقاً."
                : "Please try again shortly."}
            </p>
          </div>
        </div>
      )}
    </div>
  )
}