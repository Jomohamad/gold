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
import { useGoldPrices, usePublicFaq } from "@/hooks/use-gold"
import { pageEnabled } from "@/lib/pages"

export function HomeInfoSections() {
  const { t, lang } = useLanguage()
  const { data: faqItems } = usePublicFaq()
  // The full FAQ page may be hidden; its homepage teaser keeps the answers but
  // must not link to a route that would redirect away.
  const { data: priceData } = useGoldPrices()
  const faqLinkEnabled = pageEnabled(priceData?.settings, "faq")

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

  const sections = [
    {
      title: t("home.guideTitle"),
      paragraphs: [t("home.guideP1"), t("home.guideP2"), t("home.guideP3")],
    },
    {
      title: t("home.buySellTitle"),
      paragraphs: [t("home.buySellP1"), t("home.buySellP2")],
    },
    {
      title: t("home.calcTitle"),
      paragraphs: [t("home.calcP1"), t("home.calcP2")],
    },
    {
      title: t("home.mfgTitle"),
      paragraphs: [t("home.mfgP1"), t("home.mfgP2")],
    },
  ]

  return (
    <div className="space-y-6">
      {/* Studio Mist storytelling band: editorial columns separated by rhythm
          and hairlines instead of a stack of shadowed cards. */}
      <motion.section
        initial={{ opacity: 0, y: 20 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true }}
        transition={{ duration: 0.5 }}
        className="rounded-[28px] bg-[var(--apple-studio-mist)] p-6 sm:p-10"
      >
        <div className="grid gap-x-12 gap-y-10 md:grid-cols-2">
          {sections.map((section) => (
            <article key={section.title}>
              <h2 className="mb-3 text-[19px] leading-snug font-semibold tracking-[-0.02em] text-foreground">
                {section.title}
              </h2>
              <div className="space-y-3 text-[15px] leading-relaxed text-muted-foreground">
                {section.paragraphs.filter(Boolean).map((paragraph) => (
                  <p key={paragraph.slice(0, 48)}>{paragraph}</p>
                ))}
              </div>
            </article>
          ))}

          <article>
            <h2 className="mb-3 text-[19px] leading-snug font-semibold tracking-[-0.02em] text-foreground">
              {t("home.purityTitle")}
            </h2>
            <p className="mb-4 text-[15px] leading-relaxed text-muted-foreground">
              {t("home.purityIntro")}
            </p>
            <ul className="space-y-2.5">
              {purityItems.map((item) => (
                <li key={item} className="flex gap-3 text-[15px] leading-relaxed text-muted-foreground">
                  <span className="mt-2 size-1.5 shrink-0 rounded-full bg-[var(--apple-blue)]" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </article>
        </div>
      </motion.section>

      <motion.section
        initial={{ opacity: 0, y: 20 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true }}
        transition={{ duration: 0.5 }}
        className="overflow-hidden rounded-[28px] border border-border bg-card"
        aria-labelledby="home-faq-heading"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 px-6 pt-7 sm:px-8">
          <h2
            id="home-faq-heading"
            className="text-[24px] leading-tight font-semibold tracking-[-0.02em] text-foreground"
          >
            {t("home.faqHeading")}
          </h2>
          {faqLinkEnabled && (
            <Link href="/faq" className="apple-link text-[13px] font-medium">
              {lang === "ar" ? "كل الأسئلة" : "All questions"}
            </Link>
          )}
        </div>
        {faqs.length > 0 ? (
          <Accordion className="px-2 pb-2 sm:px-4 sm:pb-4">
            {faqs.map((faq) => (
              <AccordionItem
                key={faq.id}
                value={`item-${faq.id}`}
                className="border-b border-border px-4 last:border-b-0"
              >
                <AccordionTrigger className="py-4 text-start text-[15px] text-foreground hover:text-[var(--apple-blue)] data-[state=open]:text-[var(--apple-blue)]">
                  {faq.question}
                </AccordionTrigger>
                <AccordionContent className="pb-4 text-[14px] leading-relaxed text-muted-foreground">
                  {faq.answer}
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        ) : (
          <p className="px-6 pb-7 text-[14px] text-muted-foreground sm:px-8">
            {lang === "ar" ? "لا توجد أسئلة منشورة بعد." : "No questions are published yet."}
          </p>
        )}
      </motion.section>
    </div>
  )
}
