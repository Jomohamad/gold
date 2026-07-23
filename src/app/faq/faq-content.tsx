"use client"

import { motion } from "framer-motion"
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion"

const faqs = [
  {
    question: "ما هي العيارات المختلفة للذهب المتاحة في السوق المصري؟",
    answer:
      "العيارات الأكثر شيوعاً في مصر هي عيار 24 (99.9% نقاء)، عيار 22 (91.67% نقاء)، عيار 21 (87.5% نقاء)، وعيار 18 (75% نقاء). عيار 21 هو الأكثر استخداماً في صناعة المجوهرات في مصر.",
  },
  {
    question: "كيف يتم تحديد سعر الذهب في مصر؟",
    answer:
      "يتم تحديد أسعار الذهب في مصر بناءً على السعر العالمي للأونصة الذهبية، مع أخذ عوامل مثل العرض والطلب المحلي، سعر صرف الدولار الأمريكي، وظروف السوق المحلية في الاعتبار.",
  },
  {
    question: "ما الفرق بين سعر الشراء وسعر البيع؟",
    answer:
      "سعر الشراء هو السعر الذي تشتري به الذهب من المتجر، بينما سعر البيع هو السعر الذي يمكنك بيع الذهب به. الفرق بينهما يُعرف بـ 'السبريد' وهو هامش ربح المتجر.",
  },
  {
    question: "هل الذهب استثمار جيد في مصر؟",
    answer:
      "يعتبر الذهب تقليدياً واحداً من أكثر الاستثمارات أماناً في مصر. يُستخدم ك Hedge ضد التضخم وتقلبات العملة. ومع ذلك، يجب دائماً مراعاة الأهداف المالية الشخصية وتقسيم المحفظة الاستثمارية.",
  },
  {
    question: "كيف أحاسب وزن الذهب بالجرام؟",
    answer:
      "يمكنك استخدام حاسبة الذهب على موقعنا لإدخال الوزن بالجرام أو الأونصة أو الكيلوجرام. كما يمكنك تحويل بين الوحدات المختلفة بسهولة. الجرام الواحد يساوي 31.1035 جراماً.",
  },
  {
    question: "ما هو الجنيه الذهب المصري؟",
    answer:
      "الجنيه الذهب هو عملة ذهبية مصرية تتكون من 8 جرام من الذهب عيار 21. وهو يُعتبر من أكثر الاستثمارات الذهبية شيوعاً في مصر ويُستخدم كوسيلة للادخار والاستثمار.",
  },
  {
    question: "كم مرة يتم تحديث الأسعار على الموقع؟",
    answer:
      "نقوم بتحديث الأسعار على موقعنا بشكل دوري ومنتظم طوال أيام العمل لضمان حصولكم على أدق وأحدث الأسعار المتاحة في السوق المصري والعالمي.",
  },
  {
    question: "ما هي أفضل طريقة لشراء الذهب في مصر؟",
    answer:
      "يمكنك شراء الذهب من المتاجر المعتمدة والصياغين المرخصين. ننصح دائماً بالشراء من مصادر موثوقة والاحتفاظryfall بالإيصالات وشهادات الأصالة. كما يُفضل متابعة الأسعار قبل الشراء لاختيار التوقيت المناسب.",
  },
  {
    question: "هل يمكنني متابعة أسعار الذهب بالعملات المختلفة؟",
    answer:
      "نعم، يوفر موقعنا متابعة الأسعار بعدة عملات بما في ذلك الجنيه المصري، الدولار الأمريكي، الريال السعودي، الدرهم الإماراتي، واليورو. يمكنك التبديل بين العملات بسهولة.",
  },
  {
    question: "ما هي الخدمة المتوفرة لتنبيهات الأسعار؟",
    answer:
      "نوفر خدمة تنبيهات ذكية تتيح لك تحديد السعر المستهدف لعيار معين. بمجرد وصول السعر إلى المستوى المحدد، ستصلك تنبيهة فورية لاتخاذ القرار المناسب.",
  },
]

export function FaqContent() {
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
              أسئلة شائعة
            </span>
            <h1 className="mt-6 text-4xl font-bold tracking-tight text-foreground sm:text-5xl">
              الأسئلة{" "}
              <span className="bg-gradient-to-l from-gold to-gold-dark bg-clip-text text-transparent">
                الشائعة
              </span>
            </h1>
            <p className="mx-auto mt-4 max-w-xl text-muted-foreground">
              إجابات شاملة على أكثر الأسئلة شيوعاً حول الذهب في مصر
            </p>
          </motion.div>
        </div>
      </section>

      <section className="px-4 pb-24 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-3xl">
          <motion.div
            initial={{ opacity: 0, y: 30 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.6 }}
            className="glass overflow-hidden rounded-2xl border border-border/50"
          >
            <Accordion className="p-2">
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
          </motion.div>
        </div>
      </section>
    </div>
  )
}
