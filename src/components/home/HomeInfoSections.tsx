"use client"

import { useMemo } from "react"
import { motion } from "framer-motion"
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion"
import { useLanguage } from "@/contexts/language-context"

export function HomeInfoSections() {
  const { t } = useLanguage()

  const faqs = useMemo(
    () => [
      { question: t("home.faqQ1"), answer: t("home.faqA1") },
      { question: t("home.faqQ2"), answer: t("home.faqA2") },
      { question: t("home.faqQ3"), answer: t("home.faqA3") },
      { question: t("home.faqQ4"), answer: t("home.faqA4") },
      { question: t("home.faqQ5"), answer: t("home.faqA5") },
      { question: t("home.faqQ6"), answer: t("home.faqA6") },
    ],
    [t]
  )

  const purityItems = useMemo(
    () => [t("home.purity24"), t("home.purity22"), t("home.purity21"), t("home.purity18")],
    [t]
  )

  return (
    <div className="mt-12 space-y-6">
      <motion.section
        initial={{ opacity: 0, y: 20 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true }}
        transition={{ duration: 0.5 }}
        className="glass rounded-2xl border border-border/50 p-6 sm:p-8"
      >
        <h2 className="mb-3 text-xl font-bold text-foreground">
          {t("home.guideTitle")}
        </h2>
        <div className="space-y-3 leading-relaxed text-muted-foreground">
          <p>{t("home.guideP1")}</p>
          <p>{t("home.guideP2")}</p>
          <p>{t("home.guideP3")}</p>
        </div>
      </motion.section>

      <motion.section
        initial={{ opacity: 0, y: 20 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true }}
        transition={{ duration: 0.5 }}
        className="glass rounded-2xl border border-border/50 p-6 sm:p-8"
      >
        <h2 className="mb-3 text-xl font-bold text-foreground">
          {t("home.purityTitle")}
        </h2>
        <p className="mb-3 leading-relaxed text-muted-foreground">
          {t("home.purityIntro")}
        </p>
        <ul className="space-y-2 leading-relaxed text-muted-foreground">
          {purityItems.map((item) => (
            <li key={item} className="flex gap-2">
              <span className="mt-1 size-1.5 shrink-0 rounded-full bg-gold" />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </motion.section>

      <motion.section
        initial={{ opacity: 0, y: 20 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true }}
        transition={{ duration: 0.5 }}
        className="glass rounded-2xl border border-border/50 p-6 sm:p-8"
      >
        <h2 className="mb-3 text-xl font-bold text-foreground">
          {t("home.buySellTitle")}
        </h2>
        <div className="space-y-3 leading-relaxed text-muted-foreground">
          <p>{t("home.buySellP1")}</p>
          <p>{t("home.buySellP2")}</p>
        </div>
      </motion.section>

      <motion.section
        initial={{ opacity: 0, y: 20 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true }}
        transition={{ duration: 0.5 }}
        className="glass rounded-2xl border border-border/50 p-6 sm:p-8"
      >
        <h2 className="mb-3 text-xl font-bold text-foreground">
          {t("home.calcTitle")}
        </h2>
        <div className="space-y-3 leading-relaxed text-muted-foreground">
          <p>{t("home.calcP1")}</p>
          <p>{t("home.calcP2")}</p>
        </div>
      </motion.section>

      <motion.section
        initial={{ opacity: 0, y: 20 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true }}
        transition={{ duration: 0.5 }}
        className="glass rounded-2xl border border-border/50 p-6 sm:p-8"
      >
        <h2 className="mb-3 text-xl font-bold text-foreground">
          {t("home.mfgTitle")}
        </h2>
        <div className="space-y-3 leading-relaxed text-muted-foreground">
          <p>{t("home.mfgP1")}</p>
          <p>{t("home.mfgP2")}</p>
        </div>
      </motion.section>

      <motion.section
        initial={{ opacity: 0, y: 20 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true }}
        transition={{ duration: 0.5 }}
        className="glass overflow-hidden rounded-2xl border border-border/50"
      >
        <h2 className="px-6 pt-6 text-xl font-bold text-foreground sm:px-8">
          {t("home.faqHeading")}
        </h2>
        <Accordion className="p-2 sm:p-4">
          {faqs.map((faq, index) => (
            <AccordionItem
              key={index}
              value={`item-${index}`}
              className="border-b border-border/30 px-4 last:border-b-0"
            >
              <AccordionTrigger className="py-4 text-right text-foreground hover:no-underline hover:text-gold data-[state=open]:text-gold">
                {faq.question}
              </AccordionTrigger>
              <AccordionContent className="pb-4 text-muted-foreground leading-relaxed">
                {faq.answer}
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </motion.section>
    </div>
  )
}
