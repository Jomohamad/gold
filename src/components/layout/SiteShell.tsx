"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { usePathname } from "next/navigation"
import { useGoldPrices } from "@/hooks/use-gold"
import { useLanguage } from "@/contexts/language-context"
import { Navbar } from "@/components/layout/Navbar"
import { PriceTicker } from "@/components/layout/PriceTicker"
import { Footer } from "@/components/layout/Footer"
import { ScrollToTop } from "@/components/layout/ScrollToTop"
import { RefreshButton } from "@/components/layout/RefreshButton"
import { PriceAlertWatcher } from "@/components/layout/PriceAlertWatcher"
import { ContentProtection } from "@/components/layout/ContentProtection"
import { CookieConsent } from "@/components/consent/cookie-consent"
import { isMaintenanceActive, durationUnitMs } from "@/lib/settings-utils"

export function SiteShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const isAdmin = pathname === "/admin" || pathname.startsWith("/admin/")

  if (isAdmin) {
    // dvh (not vh): the admin shell is a fixed-height app frame, so every link
    // in the chain must track the *visible* viewport or the document grows
    // past the shell and reveals the empty page background below it.
    return <div className="min-h-dvh bg-background">{children}</div>;
  }

  return <PublicSite>{children}</PublicSite>
}

function PublicSite({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const { data } = useGoldPrices()
  const settings = useMemo(() => data?.settings ?? {}, [data?.settings])
  const { lang, setLang, t } = useLanguage()
  const langAppliedRef = useRef(false)
  const [now, setNow] = useState<number>(() => Date.now())

  const maintenanceOn = isMaintenanceActive(settings)

  useEffect(() => {
    if (!maintenanceOn) return
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [maintenanceOn])

  // Homepage-only: the owner-configured site title/description describe the
  // homepage. Applying them on every route erased the page-specific titles and
  // descriptions that generateMetadata had already rendered for item, currency,
  // news and other detail pages. The owner-managed values are Arabic, so English
  // visitors get the translated homepage metadata instead.
  useEffect(() => {
    if (pathname !== "/") return
    const title = lang === "ar" ? settings.site_title || t("seo.home.title") : t("seo.home.title")
    if (title) {
      document.title = title
    }
    let meta: HTMLMetaElement | null = document.querySelector('meta[name="description"]')
    const description =
      lang === "ar"
        ? settings.site_description || t("seo.home.description")
        : t("seo.home.description")
    if (description) {
      if (!meta) {
        meta = document.createElement("meta")
        meta.name = "description"
        document.head.appendChild(meta)
      }
      meta.content = description
    }
  }, [pathname, lang, t, settings.site_title, settings.site_description])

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

  return (
    <div className="relative flex min-h-screen flex-col bg-background">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:start-4 focus:top-4 focus:z-[110] focus:rounded-full focus:bg-primary focus:px-5 focus:py-2.5 focus:text-[13px] focus:font-medium focus:text-primary-foreground"
      >
        {lang === "ar" ? "تخطى إلى المحتوى الرئيسي" : "Skip to main content"}
      </a>
      <PriceTicker />
      <Navbar />
      <main id="main-content" className="flex-1">{children}</main>      <Footer />
      <CookieConsent />
      <ScrollToTop />
      <RefreshButton />
      <PriceAlertWatcher />

      <ContentProtection
        copyProtection={settings.security_copy_protection_enabled === "1"}
        screenshotDeterrence={settings.security_screenshot_deterrence_enabled === "1"}
      />

      {maintenanceOn && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-background">
          <div className="mx-auto max-w-md px-6 text-center">
            <h1 className="type-display text-foreground">
              {lang === "ar"
                ? settings.maintenance_message || t("maintenance.defaultMessage")
                : settings.maintenance_message_en || t("maintenance.defaultMessage")}
            </h1>
            <MaintenanceCountdown settings={settings} lang={lang} now={now} />
            <p className="mt-2 text-sm text-muted-foreground">
              {t("maintenance.tryAgain")}
            </p>
          </div>
        </div>
      )}
    </div>
  )
}

function formatRemainingMs(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000))
  const days = Math.floor(total / 86400)
  const hours = Math.floor((total % 86400) / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const seconds = total % 60
  const base = [hours, minutes, seconds].map((n) => String(n).padStart(2, "0")).join(":")
  return days > 0 ? `${days}:${base}` : base
}

function MaintenanceCountdown({
  settings,
  lang,
  now,
}: {
  settings: Record<string, string>
  lang: string
  now: number
}) {
  const startedMs = settings.maintenance_started_at
    ? new Date(settings.maintenance_started_at).getTime()
    : NaN
  const durationValue = Number(settings.maintenance_duration_value)
  const durationMs =
    Number.isFinite(durationValue) && durationValue > 0
      ? durationValue * durationUnitMs(settings.maintenance_duration_unit ?? "minutes")
      : 0
  const countUp = settings.maintenance_countdown_direction === "up"

  if (!Number.isFinite(startedMs)) return null
  if (!countUp && durationMs <= 0) return null

  const displayMs = countUp
    ? Math.max(0, now - startedMs)
    : Math.max(0, startedMs + durationMs - now)

  return (
    <div className="maintenance-countdown mt-4">
      <p className="text-xs font-medium text-muted-foreground">
        {countUp
          ? lang === "ar"
            ? "مدة الصيانة"
            : "Elapsed time"
          : lang === "ar"
            ? "الوقت المتبقي"
            : "Remaining time"}
      </p>
      <p className="mt-1 font-mono text-[34px] leading-[1.08] font-semibold tracking-[-0.02em] tabular-nums text-foreground">
        {formatRemainingMs(displayMs)}
      </p>
    </div>
  )
}