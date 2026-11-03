"use client"

import Link from "next/link"
import { Globe } from "lucide-react"
import { X } from "lucide-react"
import { useLanguage } from "@/contexts/language-context"
import { BrandLogo } from "@/components/layout/BrandLogo"
import { useGoldPrices } from "@/hooks/use-gold"
import { pageEnabled } from "@/lib/pages"
import { OPEN_CONSENT_SETTINGS_EVENT } from "@/lib/consent"

const socialLinks = [
  { platform: "Instagram", href: "https://www.instagram.com/im_notxyter?igsh=azJmZXN0cnZ1YWdz", icon: Globe },
  { platform: "X", href: "https://x.com/abdalrahmanelge", icon: X },
]

/**
 * Footer on the reference's Studio Mist surface. Legal, quick links and the
 * cookie control are all preserved; only the visual treatment changes.
 */
export function Footer() {
  const { t } = useLanguage()
  const { data } = useGoldPrices()

  const quickLinkDefs = [
    { href: "/", slug: "home" },
    { href: "/charts", slug: "charts" },
    { href: "/calculators", slug: "calculators" },
    { href: "/manufacturers", slug: "manufacturers" },
    { href: "/portfolio", slug: "portfolio" },
    { href: "/news", slug: "news" },
    { href: "/compare", slug: "compare" },
    { href: "/currency", slug: "currency" },
    { href: "/store", slug: "store" },
    { href: "/community", slug: "community" },
    { href: "/suggestions", slug: "suggestions" },
  ]

  const quickLinks = quickLinkDefs
    .filter((def) => pageEnabled(data?.settings, def.slug))
    .map((def) => ({ href: def.href, label: t(`nav.${def.slug}`) }))

  const legalLinks = [
    { href: "/about", label: t("nav.about") },
    { href: "/contact", label: t("nav.contact") },
    { href: "/privacy", label: t("nav.privacy") },
    { href: "/terms", label: t("nav.terms") },
  ]

  return (
    <footer className="apple-footer">
      <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-4">
            <Link href="/" className="flex items-center gap-2.5" aria-label={t("footer.brand")}>
              <BrandLogo className="h-11 p-1" alt="" />
              <span className="text-[15px] font-semibold tracking-[-0.02em] text-foreground">
                {t("footer.brand")}
              </span>
            </Link>
            <p className="max-w-xs text-[14px] leading-relaxed text-muted-foreground">
              {t("footer.brandDesc")}
            </p>
          </div>

          <div>
            <h3 className="mb-4 text-[12px] font-semibold tracking-[0.04em] text-muted-foreground uppercase">
              {t("footer.quickLinks")}
            </h3>
            <ul className="space-y-2.5">
              {quickLinks.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className="text-[14px] text-muted-foreground transition-colors hover:text-foreground hover:underline hover:underline-offset-4"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h3 className="mb-4 text-[12px] font-semibold tracking-[0.04em] text-muted-foreground uppercase">
              {t("footer.legal")}
            </h3>
            <ul className="space-y-2.5">
              {legalLinks.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className="text-[14px] text-muted-foreground transition-colors hover:text-foreground hover:underline hover:underline-offset-4"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
              <li>
                <button
                  type="button"
                  onClick={() => window.dispatchEvent(new Event(OPEN_CONSENT_SETTINGS_EVENT))}
                  className="text-start text-[14px] text-muted-foreground transition-colors hover:text-foreground hover:underline hover:underline-offset-4"
                >
                  {t("footer.cookieSettings")}
                </button>
              </li>
              <li>
                <Link
                  href="/faq"
                  className="text-[14px] text-muted-foreground transition-colors hover:text-foreground hover:underline hover:underline-offset-4"
                >
                  {t("nav.faq")}
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="mb-4 text-[12px] font-semibold tracking-[0.04em] text-muted-foreground uppercase">
              {t("footer.followUs")}
            </h3>
            <ul className="space-y-3">
              {socialLinks.map((social) => {
                const Icon = social.icon
                return (
                  <li key={social.platform}>
                    <a
                      href={social.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-2.5 text-[14px] text-muted-foreground transition-colors hover:text-foreground"
                    >
                      <Icon className="size-4 shrink-0" />
                      <span>{social.platform}</span>
                    </a>
                  </li>
                )
              })}
            </ul>
          </div>
        </div>

        <div className="mt-12 border-t border-[var(--apple-hairline-silver)] pt-6">
          <div className="flex flex-col items-center justify-between gap-3 sm:flex-row">
            <p className="text-[12px] text-muted-foreground">
              © {new Date().getFullYear()} {t("footer.brand")} {t("footer.copyright")}
            </p>
            <p className="text-[12px] text-muted-foreground/70">
              {t("footer.disclaimer")}
            </p>
          </div>
        </div>
      </div>
    </footer>
  )
}
