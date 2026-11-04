"use client"

import Link from "next/link"
import { useLanguage } from "@/contexts/language-context"
import { BrandLogo } from "@/components/layout/BrandLogo"
import { FooterIcon } from "@/components/layout/footer-icons"
import { useFooterConfig, useGoldPrices, type PublicFooterLink } from "@/hooks/use-gold"
import { PUBLIC_PAGES, pageEnabled } from "@/lib/pages"
import { isExternalFooterUrl, type FooterSectionKey } from "@/lib/footer"
import { OPEN_CONSENT_SETTINGS_EVENT } from "@/lib/consent"

const LINK_CLASS =
  "text-[14px] text-muted-foreground transition-colors hover:text-foreground hover:underline hover:underline-offset-4"

const HREF_TO_SLUG = new Map<string, string>([
  ["/", "home"],
  ...PUBLIC_PAGES.map((page) => [page.href, page.slug] as const),
])

/** Quick links keep honouring the per-page visibility switch they always did. */
function quickLinkPageVisible(url: string, settings: Record<string, string> | undefined): boolean {
  if (!url.startsWith("/")) return true
  const path = url.split("?")[0].split("#")[0].replace(/\/+$/, "") || "/"
  const slug = HREF_TO_SLUG.get(path)
  return slug ? pageEnabled(settings, slug) : true
}

function pickLabel(link: PublicFooterLink, lang: "ar" | "en"): string {
  return lang === "ar"
    ? link.label_ar || link.label_en
    : link.label_en || link.label_ar
}

const GRID_BY_SECTION_COUNT: Record<number, string> = {
  0: "lg:grid-cols-1",
  1: "lg:grid-cols-2",
  2: "lg:grid-cols-3",
  3: "lg:grid-cols-4",
}

/**
 * Public footer driven by the owner-managed configuration from /api/footer.
 *
 * Nothing is hardcoded here: disabled sections, disabled links and links to
 * disabled pages are filtered out before render, and the endpoint is no-store so
 * a hidden link cannot survive in a cache. The visual treatment is unchanged.
 */
export function Footer() {
  const { t, lang } = useLanguage()
  const { data: priceData } = useGoldPrices()
  const { data: footer } = useFooterConfig()

  const links = footer?.links ?? []
  const sections = footer?.sections ?? []

  const visibleSections = sections
    .map((section) => {
      const sectionLinks = links
        .filter((link) => link.section_key === section.key)
        .sort((a, b) => a.sort_order - b.sort_order || a.id - b.id)
        .filter(
          (link) =>
            section.key !== "quick_links" || quickLinkPageVisible(link.url, priceData?.settings)
        )
      return { section, links: sectionLinks }
    })
    // Legal always keeps the built-in cookie control, so it is never empty while
    // it is enabled. Every other section disappears when it has no links.
    .filter(({ section, links: sectionLinks }) =>
      section.key === "legal" ? true : sectionLinks.length > 0
    )

  const gridClass = GRID_BY_SECTION_COUNT[visibleSections.length] ?? "lg:grid-cols-1"

  function renderLink(link: PublicFooterLink, withIcon: boolean) {
    const isInternal = link.url.startsWith("/")
    const label = pickLabel(link, lang)
    const content = (
      <>
        {withIcon ? <FooterIcon name={link.icon} className="size-4 shrink-0" /> : null}
        <span>{label}</span>
      </>
    )
    const className = withIcon
      ? "flex items-center gap-2.5 text-[14px] text-muted-foreground transition-colors hover:text-foreground"
      : LINK_CLASS

    if (isInternal) {
      return (
        <Link href={link.url} className={className}>
          {content}
        </Link>
      )
    }

    const external = isExternalFooterUrl(link.url)
    return (
      <a
        href={link.url}
        className={className}
        {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
      >
        {content}
      </a>
    )
  }

  function sectionTitle(section: { key: FooterSectionKey; title_ar: string; title_en: string }) {
    const custom = lang === "ar" ? section.title_ar || section.title_en : section.title_en || section.title_ar
    if (custom) return custom
    if (section.key === "quick_links") return t("footer.quickLinks")
    if (section.key === "legal") return t("footer.legal")
    return t("footer.followUs")
  }

  return (
    <footer className="apple-footer">
      <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <div className={`grid gap-10 sm:grid-cols-2 ${gridClass}`}>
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

          {visibleSections.map(({ section, links: sectionLinks }) => {
            const withIcons = section.key === "connect"
            return (
              <div key={section.key}>
                <h3 className="mb-4 text-[12px] font-semibold tracking-[0.04em] text-muted-foreground uppercase">
                  {sectionTitle(section)}
                </h3>
                <ul className={withIcons ? "space-y-3" : "space-y-2.5"}>
                  {sectionLinks.map((link) => (
                    <li key={link.id}>{renderLink(link, withIcons)}</li>
                  ))}
                  {section.key === "legal" ? (
                    <li>
                      <button
                        type="button"
                        onClick={() => window.dispatchEvent(new Event(OPEN_CONSENT_SETTINGS_EVENT))}
                        className="text-start text-[14px] text-muted-foreground transition-colors hover:text-foreground hover:underline hover:underline-offset-4"
                      >
                        {t("footer.cookieSettings")}
                      </button>
                    </li>
                  ) : null}
                </ul>
              </div>
            )
          })}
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
