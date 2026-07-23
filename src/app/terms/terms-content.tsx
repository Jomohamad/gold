"use client"

import { motion } from "framer-motion"

const sections = [
  {
    titleEn: "Acceptance of Terms",
    titleAr: "قبول الشروط",
    content:
      "باستخدامك لموقع ذهب، فإنك توافق على هذه الشروط والأحكام. إذا كنت لا توافق على أي من هذه الشروط، يرجى عدم استخدام الموقع.",
  },
  {
    titleEn: "Service Description",
    titleAr: "وصف الخدمة",
    content:
      "يوفر موقع ذهب معلومات عن أسعار الذهب في مصر بشكل لحظي وتحليلات وبيانات إحصائية. هذه المعلومات تُقدم لأغراض إعلامية فقط ولا تُعتبر نصيحة مالية أو استثمارية.",
  },
  {
    titleEn: "Accuracy of Information",
    titleAr: "دقة المعلومات",
    content:
      "نبذل قصارى جهدنا لضمان دقة المعلومات المقدمة على الموقع، إلا أنه لا ضمان لدقة أو اكتمال هذه المعلومات. الأسعار المعروضة تقريبية وقد تختلف عن الأسعار الفعلية في السوق.",
  },
  {
    titleEn: "User Responsibilities",
    titleAr: "مسؤوليات المستخدم",
    content:
      "يتحمل المستخدم المسؤولية الكاملة عن استخدام الموقع والمعلومات المقدمة فيه. يجب على المستخدم التحقق من الأسعار والمعلومات من مصادر موثوقة قبل اتخاذ أي قرارات مالية.",
  },
  {
    titleEn: "Intellectual Property",
    titleAr: "الملكية الفكرية",
    content:
      "جميع المحتويات الموجودة على الموقع، بما في ذلك النصوص والصور والشعارات والبرامج، هي ملك لمنصة ذهب ومحمية بقوانين حقوق الملكية الفكرية. يُمنع أي نسخ أو إعادة إنتاج دون إذن مسبق.",
  },
  {
    titleEn: "Limitation of Liability",
    titleAr: "تحديد المسؤولية",
    content:
      "لا تتحمل منصة ذهب أي مسؤولية عن أي أضرار مباشرة أو غير مباشرة قد تنشأ عن استخدام الموقع أو الاعتماد على المعلومات المقدمة فيه.",
  },
  {
    titleEn: "Third-Party Links",
    titleAr: "روابط الأطراف الثالثة",
    content:
      "قد يحتوي الموقع على روابط لمواقع أطراف ثالثة. نحن لسنا مسؤولين عن محتوى أو سياسات خصوصية هذه المواقع.",
  },
  {
    titleEn: "Modifications",
    titleAr: "التعديلات",
    content:
      "نحتفظ بحق تعديل هذه الشروط والأحكام في أي وقت دون إشعار مسبق. يُنصح بمراجعة هذه الصفحة بشكل دوري.",
  },
  {
    titleEn: "Governing Law",
    titleAr: "القانون الحاكم",
    content:
      "تخضع هذه الشروط والأحكام لقوانين جمهورية مصر العربية. أي نزاعات تنشأ عن استخدام الموقع تخضع لاختصاص المحاكم المصرية.",
  },
  {
    titleEn: "Contact",
    titleAr: "التواصل",
    content:
      "لأي استفسارات حول هذه الشروط والأحكام، يرجى التواصل معنا عبر صفحة 'تواصل معنا' أو عبر البريد الإلكتروني info@dhahab.com.",
  },
]

export function TermsContent() {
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
              Terms of Service
            </span>
            <h1 className="mt-6 text-4xl font-bold tracking-tight text-foreground sm:text-5xl">
              الشروط{" "}
              <span className="bg-gradient-to-l from-gold to-gold-dark bg-clip-text text-transparent">
                والأحكام
              </span>
            </h1>
            <p className="mx-auto mt-4 max-w-xl text-muted-foreground">
              آخر تحديث: يوليو 2026
            </p>
          </motion.div>
        </div>
      </section>

      <section className="px-4 pb-24 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-3xl space-y-6">
          {sections.map((section, index) => (
            <motion.div
              key={section.titleEn}
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.5, delay: index * 0.05 }}
              className="glass rounded-2xl border border-border/50 p-6 sm:p-8"
            >
              <div className="mb-1 text-xs font-semibold uppercase tracking-wider text-gold">
                {section.titleEn}
              </div>
              <h2 className="mb-3 text-xl font-bold text-foreground">
                {section.titleAr}
              </h2>
              <p className="leading-relaxed text-muted-foreground">
                {section.content}
              </p>
            </motion.div>
          ))}
        </div>
      </section>
    </div>
  )
}
