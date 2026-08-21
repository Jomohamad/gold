"use client"

import { motion } from "framer-motion"
import { useLanguage } from "@/contexts/language-context"

const sections = [
  {
    titleEn: "Acceptance of Terms",
    titleAr: "قبول الشروط",
    contentAr: "باستخدامك لموقع ذهب، فإنك توافق على هذه الشروط والأحكام. إذا كنت لا توافق على أي من هذه الشروط، يرجى عدم استخدام الموقع.",
    contentEn: "By using the Dhahab website, you agree to these terms and conditions. If you do not agree to any of these terms, please do not use the website.",
  },
  {
    titleEn: "Service Description",
    titleAr: "وصف الخدمة",
    contentAr: "يوفر موقع ذهب معلومات عن أسعار الذهب في مصر بشكل لحظي وتحليلات وبيانات إحصائية. هذه المعلومات تُقدم لأغراض إعلامية فقط ولا تُعتبر نصيحة مالية أو استثمارية.",
    contentEn: "The Dhahab website provides information about gold prices in Egypt in real-time, along with analytics and statistical data. This information is provided for informational purposes only and does not constitute financial or investment advice.",
  },
  {
    titleEn: "Accuracy of Information",
    titleAr: "دقة المعلومات",
    contentAr: "نبذل قصارى جهدنا لضمان دقة المعلومات المقدمة على الموقع، إلا أنه لا ضمان لدقة أو اكتمال هذه المعلومات. الأسعار المعروضة تقريبية وقد تختلف عن الأسعار الفعلية في السوق.",
    contentEn: "We make every effort to ensure the accuracy of the information provided on the website, but there is no guarantee of the accuracy or completeness of this information. Prices shown are approximate and may differ from actual market prices.",
  },
  {
    titleEn: "User Responsibilities",
    titleAr: "مسؤوليات المستخدم",
    contentAr: "يتحمل المستخدم المسؤولية الكاملة عن استخدام الموقع والمعلومات المقدمة فيه. يجب على المستخدم التحقق من الأسعار والمعلومات من مصادر موثوقة قبل اتخاذ أي قرارات مالية.",
    contentEn: "The user is fully responsible for using the website and the information provided therein. Users should verify prices and information from reliable sources before making any financial decisions.",
  },
  {
    titleEn: "Intellectual Property",
    titleAr: "الملكية الفكرية",
    contentAr: "جميع المحتويات الموجودة على الموقع، بما في ذلك النصوص والصور والشعارات والبرامج، هي ملك لمنصة ذهب ومحمية بقوانين حقوق الملكية الفكرية. يُمنع أي نسخ أو إعادة إنتاج دون إذن مسبق.",
    contentEn: "All content on the website, including text, images, logos, and software, is owned by Dhahab platform and protected by intellectual property laws. Any copying or reproduction without prior permission is prohibited.",
  },
  {
    titleEn: "Limitation of Liability",
    titleAr: "تحديد المسؤولية",
    contentAr: "لا تتحمل منصة ذهب أي مسؤولية عن أي أضرار مباشرة أو غير مباشرة قد تنشأ عن استخدام الموقع أو الاعتماد على المعلومات المقدمة فيه.",
    contentEn: "Dhahab platform assumes no liability for any direct or indirect damages that may arise from using the website or relying on the information provided therein.",
  },
  {
    titleEn: "Third-Party Links",
    titleAr: "روابط الأطراف الثالثة",
    contentAr: "قد يحتوي الموقع على روابط لمواقع أطراف ثالثة. نحن لسنا مسؤولين عن محتوى أو سياسات خصوصية هذه المواقع.",
    contentEn: "The website may contain links to third-party websites. We are not responsible for the content or privacy policies of these websites.",
  },
  {
    titleEn: "Modifications",
    titleAr: "التعديلات",
    contentAr: "نحتفظ بحق تعديل هذه الشروط والأحكام في أي وقت دون إشعار مسبق. يُنصح بمراجعة هذه الصفحة بشكل دوري.",
    contentEn: "We reserve the right to modify these terms and conditions at any time without prior notice. It is recommended to review this page periodically.",
  },
  {
    titleEn: "Governing Law",
    titleAr: "القانون الحاكم",
    contentAr: "تخضع هذه الشروط والأحكام لقوانين جمهورية مصر العربية. أي نزاعات تنشأ عن استخدام الموقع تخضع لاختصاص المحاكم المصرية.",
    contentEn: "These terms and conditions are governed by the laws of the Arab Republic of Egypt. Any disputes arising from the use of the website are subject to the jurisdiction of Egyptian courts.",
  },
  {
    titleEn: "Contact",
    titleAr: "التواصل",
    contentAr: "لأي استفسارات حول هذه الشروط والأحكام، يرجى التواصل معنا عبر صفحة 'تواصل معنا' أو عبر البريد الإلكتروني eegoldlive@gmail.com.",
    contentEn: "For any inquiries about these terms and conditions, please contact us through the 'Contact Us' page or via email at eegoldlive@gmail.com.",
  },
]

export function TermsContent() {
  const { lang, t } = useLanguage()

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
              {t("terms.badge")}
            </span>
            <h1 className="mt-6 text-4xl font-bold tracking-tight text-foreground sm:text-5xl">
              {t("terms.title")}
            </h1>
            <p className="mx-auto mt-4 max-w-xl text-muted-foreground">
              {t("terms.lastUpdated")}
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
                {lang === "ar" ? section.contentAr : section.contentEn}
              </p>
            </motion.div>
          ))}
        </div>
      </section>
    </div>
  )
}
