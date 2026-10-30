"use client"

import { useMemo } from "react"
import Link from "next/link"
import { motion } from "framer-motion"
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion"
import { useLanguage } from "@/contexts/language-context"
import { usePublicFaq } from "@/hooks/use-gold"

export function HomeInfoSections() {
  const { t, lang } = useLanguage()
  const { data: faqItems } = usePublicFaq()

  // The homepage stays a summary: at most five published questions. The full,
  // grouped list remains on /faq (linked below and in the footer), and the FAQ
  // rows themselves are untouched.
  const faqs = useMemo(
    () =>
      (faqItems ?? [])
        .map((item) => ({
          id: item.id,
          question: lang === "ar" ? item.question_ar || item.question_en : item.question_en || item.question_ar,
          answer: lang === "ar" ? item.answer_ar || item.answer_en : item.answer_en || item.answer_ar,
        }))
        .filter((item) => item.question && item.answer)
        .slice(0, 5),
    [faqItems, lang]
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
        className="surface-premium rounded-2xl p-6 sm:p-8"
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
        className="surface-premium rounded-2xl p-6 sm:p-8"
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
        className="surface-premium rounded-2xl p-6 sm:p-8"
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
        className="surface-premium rounded-2xl p-6 sm:p-8"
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
        className="surface-premium rounded-2xl p-6 sm:p-8"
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
        className="surface-premium overflow-hidden rounded-2xl"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 px-6 pt-6 sm:px-8">
          <h2 className="text-xl font-bold text-foreground">
            {t("home.faqHeading")}
          </h2>
          <Link
            href="/faq"
            className="text-sm font-medium text-gold transition-colors hover:text-gold/80"
          >
            {lang === "ar" ? "كل الأسئلة" : "All questions"}
          </Link>
        </div>
        {faqs.length > 0 ? (
          <Accordion className="p-2 sm:p-4">
            {faqs.map((faq) => (
              <AccordionItem
                key={faq.id}
                value={`item-${faq.id}`}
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
        ) : (
          <p className="px-6 pb-6 text-sm text-muted-foreground sm:px-8">
            {lang === "ar" ? "لا توجد أسئلة منشورة بعد." : "No questions are published yet."}
          </p>
        )}
      </motion.section>
    </div>
  )
}
