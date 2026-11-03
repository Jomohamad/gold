"use client"

import { motion } from "framer-motion"
import {
  Shield,
  TrendingUp,
  Bell,
  BarChart3,
  Coins,
  Globe,
} from "lucide-react"
import { useLanguage } from "@/contexts/language-context"
import { ABOUT_PAGE } from "@/lib/page-content"
import { usePageContent, type PageFieldValue } from "@/hooks/use-page-content"

const FEATURE_ICONS = [TrendingUp, Shield, Bell, BarChart3, Coins, Globe]

export function AboutContent({ fields }: { fields: PageFieldValue[] | null }) {
  const { lang } = useLanguage()
  const { get } = usePageContent(ABOUT_PAGE, fields)
  const features = FEATURE_ICONS.map((icon, index) => ({
    icon,
    title: get(`feature${index + 1}Title`, lang),
    description: get(`feature${index + 1}Desc`, lang),
  }))

  return (
    <div className="min-h-screen">
      <section className="relative overflow-hidden px-4 py-24 sm:px-6 lg:px-8">
        <div className="pointer-events-none absolute inset-0 hidden" />
        <div className="relative mx-auto max-w-5xl text-center">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6 }}
          >
            <span className="type-kicker mb-4 block">
              {get("badge", lang)}
            </span>
            <h1 className="mt-6 text-4xl font-semibold tracking-tight text-foreground sm:text-5xl lg:text-6xl">
              {get("title", lang)}
            </h1>
          </motion.div>

          <motion.p
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.2 }}
            className="mx-auto mt-6 max-w-2xl text-lg leading-relaxed text-muted-foreground"
          >
            {get("description", lang)}
          </motion.p>
        </div>
      </section>

      <section className="px-4 py-20 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-5xl">
          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {features.map((feature, index) => (
              <motion.div
                key={feature.title}
                initial={{ opacity: 0, y: 30 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: "-50px" }}
                transition={{ duration: 0.5, delay: index * 0.1 }}
                className="bg-card group relative overflow-hidden rounded-2xl border border-border p-6 transition-all duration-300 hover:border-[var(--apple-blue)]/30 "
              >
                <div className="absolute -top-12 -left-12 h-32 w-32 rounded-full bg-[var(--apple-paper-frost)] transition-all duration-500 group-hover:scale-150 group-hover:bg-secondary" />
                <div className="relative">
                  <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-secondary text-[var(--apple-blue)] transition-colors group-hover:bg-secondary">
                    <feature.icon className="h-6 w-6" />
                  </div>
                  <h3 className="mb-2 text-[17px] leading-snug font-semibold tracking-[-0.02em] text-foreground">
                    {feature.title}
                  </h3>
                  <p className="text-sm leading-relaxed text-muted-foreground">
                    {feature.description}
                  </p>
                </div>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      <section className="px-4 pb-24 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-5xl">
          <motion.div
            initial={{ opacity: 0, y: 30 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.6 }}
            className="bg-card relative overflow-hidden rounded-3xl border border-border p-10 text-center sm:p-14"
          >
            <div className="pointer-events-none absolute -top-20 -right-20 h-60 w-60 rounded-full bg-[var(--apple-paper-frost)]" />
            <div className="pointer-events-none absolute -bottom-20 -left-20 h-60 w-60 rounded-full bg-[var(--apple-paper-frost)]" />
            <div className="relative">
              <h2 className="text-[28px] leading-[1.1] font-semibold tracking-[-0.02em] text-foreground sm:text-3xl">
                {get("visionTitle", lang)}
              </h2>
              <p className="mx-auto mt-4 max-w-2xl text-muted-foreground leading-relaxed">
                {get("visionDesc", lang)}
              </p>
            </div>
          </motion.div>
        </div>
      </section>
    </div>
  )
}