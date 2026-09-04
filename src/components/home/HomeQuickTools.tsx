"use client"

import Link from "next/link"
import { motion } from "framer-motion"
import { Globe, Calculator, BarChart3, Scale, History, ArrowRight, ArrowLeft } from "lucide-react"
import { Card, CardContent } from "@/components/ui/card"
import { useLanguage } from "@/contexts/language-context"
import { CURRENCIES } from "@/types"

export function HomeQuickTools() {
  const { lang, t } = useLanguage()
  const isRtl = lang === "ar"

  const tools = [
    { href: "/calculators", label: t("home.toolsCalculators"), icon: Calculator },
    { href: "/charts", label: t("home.toolsCharts"), icon: BarChart3 },
    { href: "/compare", label: t("home.toolsCompare"), icon: Scale },
    { href: "/history", label: t("home.toolsHistory"), icon: History },
  ]

  return (
    <motion.section
      initial={{ opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true }}
      transition={{ duration: 0.5 }}
      aria-labelledby="home-tools-heading"
    >
      <Card className="glass overflow-hidden border border-border/50">
        <CardContent className="p-6 sm:p-8">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 id="home-tools-heading" className="text-xl font-bold text-foreground">
                {t("home.toolsTitle")}
              </h2>
              <p className="text-sm text-muted-foreground">{t("home.toolsSubtitle")}</p>
            </div>
          </div>

          <div className="mt-6 grid gap-4 sm:grid-cols-2">
            <div className="rounded-xl border border-border/50 p-4">
              <div className="mb-3 flex items-center gap-2">
                <Globe className="size-4 text-gold" aria-hidden="true" />
                <h3 className="text-sm font-semibold text-foreground">{t("home.toolsCurrencies")}</h3>
              </div>
              <ul className="space-y-1.5">
                {CURRENCIES.map((c) => (
                  <li key={c.code}>
                    <Link
                      href={`/currency/${c.code}`}
                      className="flex items-center justify-between rounded-lg px-2 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-muted/40 hover:text-foreground"
                    >
                      <span className="flex items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-gold">{c.code}</span>
                        <span>{lang === "ar" ? c.name_ar : c.name_en}</span>
                      </span>
                      <span className="text-xs">
                        {isRtl ? <ArrowLeft aria-hidden className="size-3 opacity-60" /> : <ArrowRight aria-hidden className="size-3 opacity-60" />}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-xl border border-border/50 p-4">
              <div className="mb-3 flex items-center gap-2">
                <Calculator className="size-4 text-gold" aria-hidden="true" />
                <h3 className="text-sm font-semibold text-foreground">{t("home.toolsTitle")}</h3>
              </div>
              <ul className="space-y-1.5">
                {tools.map((tool) => (
                  <li key={tool.href}>
                    <Link
                      href={tool.href}
                      className="flex items-center justify-between rounded-lg px-2 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-muted/40 hover:text-foreground"
                    >
                      <span className="flex items-center gap-2">
                        <tool.icon className="size-3.5 text-gold/80" aria-hidden="true" />
                        <span>{tool.label}</span>
                      </span>
                      <span className="text-xs">
                        {isRtl ? <ArrowLeft aria-hidden className="size-3 opacity-60" /> : <ArrowRight aria-hidden className="size-3 opacity-60" />}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
              <div className="mt-4 border-t border-border/50 pt-3 text-sm">
                <Link
                  href="/currency"
                  className="inline-flex items-center gap-1 font-medium text-gold hover:underline"
                >
                  {t("home.toolsCurrencies")}
                  <span aria-hidden>{isRtl ? "←" : "→"}</span>
                </Link>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>
    </motion.section>
  )
}
