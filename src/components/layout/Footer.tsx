"use client"

import Link from "next/link"
import { Coins, Globe } from "lucide-react"
import { X } from "lucide-react"
import { useLanguage } from "@/contexts/language-context"
import { useGoldPrices } from "@/hooks/use-gold"
import { pageEnabled } from "@/lib/pages"
import { OPEN_CONSENT_SETTINGS_EVENT } from "@/lib/consent"

const socialLinks = [
  { platform: "Instagram", href: "https://www.instagram.com/im_notxyter?igsh=azJmZXN0cnZ1YWdz", icon: Globe },
  { platform: "X", href: "https://x.com/abdalrahmanelge", icon: X },
]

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
    { href: "/faq", slug: "faq" },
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
    <footer className="relative border-t border-border bg-card">
      <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-l from-transparent via-gold/50 to-transparent" />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-40 bg-[radial-gradient(40rem_12rem_at_50%_-20%,color-mix(in_oklch,var(--color-gold)_10%,transparent),transparent_70%)]"
      />

      <div className="relative mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-4">
            <Link href="/" className="flex items-center gap-2.5">
              <div className="flex size-9 items-center justify-center rounded-xl bg-gold/10 text-gold">
                <Coins className="size-5" />
              </div>
              <span className="text-gradient-gold text-lg font-extrabold">
                {t("footer.brand")}
              </span>
            </Link>
            <p className="text-sm leading-relaxed text-muted-foreground">
              {t("footer.brandDesc")}
            </p>
          </div>

          <div>
            <h3 className="mb-4 text-sm font-semibold text-foreground">
              {t("footer.quickLinks")}
            </h3>
            <ul className="space-y-2.5">
              {quickLinks.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className="text-sm text-muted-foreground transition-colors hover:text-gold"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h3 className="mb-4 text-sm font-semibold text-foreground">
              {t("footer.legal")}
            </h3>
            <ul className="space-y-2.5">
              {legalLinks.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className="text-sm text-muted-foreground transition-colors hover:text-gold"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
              <li>
                <button
                  type="button"
                  onClick={() => window.dispatchEvent(new Event(OPEN_CONSENT_SETTINGS_EVENT))}
                  className="text-start text-sm text-muted-foreground transition-colors hover:text-gold"
                >
                  {t("footer.cookieSettings")}
                </button>
              </li>
              <li>
                <Link
                  href="/faq"
                  className="text-sm text-muted-foreground transition-colors hover:text-gold"
                >
                  {t("nav.faq")}
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="mb-4 text-sm font-semibold text-foreground">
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
                      className="flex items-center gap-2.5 text-sm text-muted-foreground transition-colors hover:text-gold"
                    >
                      <Icon className="size-4 shrink-0 text-gold" />
                      <span>{social.platform}</span>
                    </a>
                  </li>
                )
              })}
            </ul>

          </div>
        </div>

        <div className="mt-10 border-t border-border pt-6">
          <div className="flex flex-col items-center justify-between gap-3 sm:flex-row">
            <p className="text-xs text-muted-foreground">
              © {new Date().getFullYear()} {t("footer.brand")} {t("footer.copyright")}
            </p>
            <p className="text-xs text-muted-foreground/60">
              {t("footer.disclaimer")}
            </p>
          </div>
        </div>
      </div>
    </footer>
  )
}
