"use client"

import { motion } from "framer-motion"
import { useLanguage } from "@/contexts/language-context"
import { PRIVACY_PAGE } from "@/lib/page-content"
import { usePageContent, type PageFieldValue } from "@/hooks/use-page-content"

/**
 * Section order comes from the page registry in `page-content.ts`, and the text
 * for each section comes from the database (falling back to the shipped
 * defaults). Both languages are managed from Admin → Pages.
 */
function sectionIds() {
  return PRIVACY_PAGE.fields
    .filter((f) => f.group.startsWith("s"))
    .reduce<string[]>((acc, f) => {
      const n = f.group.slice(1)
      if (!acc.includes(n)) acc.push(n)
      return acc
    }, [])
    .sort((a, b) => Number(a) - Number(b))
}

export function PrivacyContent({ fields }: { fields: PageFieldValue[] | null }) {
  const { lang } = useLanguage()
  const { get } = usePageContent(PRIVACY_PAGE, fields)
  const sections = sectionIds()

  return (
    <div className="min-h-screen">
      <section className="relative overflow-hidden px-4 py-24 sm:px-6 lg:px-8">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(251,191,36,0.08),transparent_60%)]" />
        <div className="relative mx-auto max-w-3xl text-center">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6 }}
          >
            <span className="mb-4 inline-block rounded-full border border-gold/20 bg-gold/10 px-4 py-1.5 text-sm font-medium text-gold">
              {get("badge", lang)}
            </span>
            <h1 className="mt-6 text-4xl font-bold tracking-tight text-foreground sm:text-5xl">
              {get("title", lang)}
            </h1>
            <p className="mx-auto mt-4 max-w-xl text-muted-foreground">
              {get("lastUpdated", lang)}
            </p>
          </motion.div>
        </div>
      </section>

      <section className="px-4 pb-24 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-3xl space-y-6">
          {sections.map((n, index) => (
            <motion.div
              key={n}
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.5, delay: index * 0.05 }}
              className="glass rounded-2xl border border-border/50 p-6 sm:p-8"
            >
              <div className="mb-1 text-xs font-semibold uppercase tracking-wider text-gold">
                {get(`s${n}Title`, lang === "ar" ? "en" : "ar")}
              </div>
              <h2 className="mb-3 text-xl font-bold text-foreground">
                {get(`s${n}Title`, lang)}
              </h2>
              <p className="leading-relaxed text-muted-foreground">
                {get(`s${n}Body`, lang)}
              </p>
            </motion.div>
          ))}
        </div>
      </section>
    </div>
  )
}