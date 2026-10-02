"use client";

import { useMemo, useState } from "react";
import { motion } from "framer-motion";
import { HelpCircle, Search } from "lucide-react";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Input } from "@/components/ui/input";
import { useLanguage } from "@/contexts/language-context";
import type { FaqGroup } from "./faq-content";

/**
 * Renders the FAQ entries the owner manages in Admin -> FAQ, grouped by category
 * with a filter so a long list stays easy to read. Questions with no text in the
 * active language are skipped rather than rendered blank.
 */
export function FaqClient({ groups, total }: { groups: FaqGroup[]; total: number }) {
  const { t, lang } = useLanguage();
  const [filter, setFilter] = useState("");

  const term = filter.trim().toLowerCase();

  const visible = useMemo(() => {
    if (!term) return groups;
    return groups
      .map((g) => ({
        ...g,
        items: g.items.filter((item) => {
          const question = lang === "ar" ? item.questionAr : item.questionEn;
          const answer = lang === "ar" ? item.answerAr : item.answerEn;
          const haystack = `${question} ${answer}`.toLowerCase();
          return haystack.includes(term);
        }),
      }))
      .filter((g) => g.items.length > 0);
  }, [groups, term, lang]);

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
              {t("faq.badge")}
            </span>
            <h1 className="mt-6 text-4xl font-bold tracking-tight text-foreground sm:text-5xl">
              {t("faq.title")}
            </h1>
            <p className="mx-auto mt-4 max-w-xl text-muted-foreground">{t("faq.subtitle")}</p>
          </motion.div>
        </div>
      </section>

      <section className="px-4 pb-24 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-3xl">
          {total > 0 && (
            <div className="relative mb-6">
              <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder={lang === "ar" ? "ابحث في الأسئلة الشائعة" : "Search the questions"}
                aria-label={lang === "ar" ? "ابحث في الأسئلة الشائعة" : "Search the questions"}
                className="h-11 ps-9"
              />
            </div>
          )}

          {visible.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-border/40 bg-card/40 px-6 py-16 text-center">
              <HelpCircle className="mb-3 size-10 text-muted-foreground/40" />
              <p className="text-base font-semibold text-foreground">
                {lang === "ar" ? "لا توجد نتائج مطابقة" : "No matching questions"}
              </p>
              <p className="mt-1 text-sm text-muted-foreground">
                {lang === "ar"
                  ? "جرّب كلمة أخرى أو امسح البحث لعرض كل الأسئلة."
                  : "Try another word, or clear the search to see every question."}
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-6">
              {visible.map((group, index) => (
                <motion.div
                  key={group.category}
                  initial={{ opacity: 0, y: 30 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true }}
                  transition={{ duration: 0.5, delay: Math.min(index * 0.05, 0.2) }}
                  className="glass overflow-hidden rounded-2xl border border-border/50"
                >
                  <div className="flex items-center gap-2 border-b border-border/40 bg-gold/5 px-5 py-3">
                    <h2 className="text-sm font-bold text-gold">
                      {lang === "ar" ? group.ar : group.en}
                    </h2>
                    <span className="text-[11px] text-muted-foreground" dir="ltr">
                      {group.items.length}
                    </span>
                  </div>

                  <Accordion className="p-2">
                    {group.items.map((item, itemIndex) => {
                      const question = lang === "ar" ? item.questionAr : item.questionEn;
                      const answer = lang === "ar" ? item.answerAr : item.answerEn;
                      // Fall back to the other language rather than showing a
                      // blank row when a translation is still missing.
                      const questionText = question || (lang === "ar" ? item.questionEn : item.questionAr);
                      const answerText = answer || (lang === "ar" ? item.answerEn : item.answerAr);
                      if (!questionText) return null;

                      return (
                        <AccordionItem
                          key={item.id}
                          value={`faq-${group.category}-${itemIndex}`}
                          className="border-b border-border/30 px-4 last:border-b-0"
                        >
                          <AccordionTrigger className="py-4 text-right text-foreground hover:no-underline hover:text-gold data-[state=open]:text-gold">
                            {questionText}
                          </AccordionTrigger>
                          <AccordionContent className="pb-4 leading-relaxed text-muted-foreground">
                            {answerText}
                          </AccordionContent>
                        </AccordionItem>
                      );
                    })}
                  </Accordion>
                </motion.div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
