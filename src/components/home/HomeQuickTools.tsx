"use client"

import Link from "next/link"
import { motion } from "framer-motion"
import { Globe, Calculator, BarChart3, Scale, History, ArrowRight, ArrowLeft } from "lucide-react"
import { SectionHeading } from "@/components/ui/section-heading"
import { useLanguage } from "@/contexts/language-context"
import { useGoldPrices } from "@/hooks/use-gold"
import { pageEnabled } from "@/lib/pages"
import { CURRENCIES } from "@/types"

export function HomeQuickTools() {
  const { lang, t } = useLanguage()
  const isRtl = lang === "ar"
  // Hidden pages must not be reachable from homepage quick links either:
  // each tool is dropped as soon as its page toggle is switched off.
  const { data } = useGoldPrices()
  const settings = data?.settings
  const currencyEnabled = pageEnabled(settings, "currency")

  const tools = [
    { slug: "calculators", href: "/calculators", label: t("home.toolsCalculators"), icon: Calculator },
    { slug: "charts", href: "/charts", label: t("home.toolsCharts"), icon: BarChart3 },
    { slug: "compare", href: "/compare", label: t("home.toolsCompare"), icon: Scale },
    { slug: "history", href: "/history", label: t("home.toolsHistory"), icon: History },
  ].filter((tool) => pageEnabled(settings, tool.slug))

  // Nothing left to show (every tool and the currency page are hidden).
  if (tools.length === 0 && !currencyEnabled) return null

  return (
    <motion.section
      initial={{ opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true }}
      transition={{ duration: 0.5 }}
      aria-labelledby="home-tools-heading"
      className="space-y-6"
    >
      <SectionHeading
        id="home-tools-heading"
        title={t("home.toolsTitle")}
        subtitle={t("home.toolsSubtitle")}
      />

      <div className="grid gap-4 sm:grid-cols-2">
        {currencyEnabled && (
          <div className="rounded-[28px] border border-border bg-card p-7">
          <div className="mb-5 flex items-center gap-2.5">
            <div className="flex size-9 items-center justify-center rounded-full bg-secondary">
              <Globe className="size-4 text-foreground" aria-hidden="true" />
            </div>
            <h3 className="text-[17px] font-semibold tracking-[-0.02em] text-foreground">
              {t("home.toolsCurrencies")}
            </h3>
          </div>
          <ul className="space-y-1">
            {CURRENCIES.map((c) => (
              <li key={c.code}>
                <Link
                  href={`/currency/${c.code}`}
                  className="flex items-center justify-between rounded-[10px] px-2.5 py-2 text-[14px] text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
                >
                  <span className="flex items-center gap-2.5">
                    <span className="font-mono text-[11px] font-semibold text-[var(--apple-blue)]">
                      {c.code}
                    </span>
                    <span>{lang === "ar" ? c.name_ar : c.name_en}</span>
                  </span>
                  <span aria-hidden className="text-muted-foreground/60">
                    {isRtl ? <ArrowLeft className="size-3" /> : <ArrowRight className="size-3" />}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          </div>
        )}

        {tools.length > 0 && (
          <div className="rounded-[28px] border border-border bg-card p-7">
          <div className="mb-5 flex items-center gap-2.5">
            <div className="flex size-9 items-center justify-center rounded-full bg-secondary">
              <Calculator className="size-4 text-foreground" aria-hidden="true" />
            </div>
            <h3 className="text-[17px] font-semibold tracking-[-0.02em] text-foreground">
              {t("home.toolsTitle")}
            </h3>
          </div>
          <ul className="space-y-1">
            {tools.map((tool) => (
              <li key={tool.href}>
                <Link
                  href={tool.href}
                  className="flex items-center justify-between rounded-[10px] px-2.5 py-2 text-[14px] text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
                >
                  <span className="flex items-center gap-2.5">
                    <tool.icon className="size-3.5 text-foreground/60" aria-hidden="true" />
                    <span>{tool.label}</span>
                  </span>
                  <span aria-hidden className="text-muted-foreground/60">
                    {isRtl ? <ArrowLeft className="size-3" /> : <ArrowRight className="size-3" />}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          {currencyEnabled && (
          <div className="mt-5 border-t border-border pt-4">
            <Link
              href="/currency"
              className="apple-link inline-flex items-center gap-1 text-[13px] font-medium"
            >
              {t("home.toolsCurrencies")}
              <span aria-hidden>{isRtl ? "←" : "→"}</span>
            </Link>
          </div>
          )}
          </div>
        )}
      </div>
    </motion.section>
  )
}
