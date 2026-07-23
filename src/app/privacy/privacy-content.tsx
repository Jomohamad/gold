"use client"

import { motion } from "framer-motion"

const sections = [
  {
    titleEn: "Information We Collect",
    titleAr: "المعلومات التي نجمعها",
    content:
      "نقوم بجمع معلومات شخصية مثل اسمك وعنوان بريدك الإلكتروني ورقم هاتفك عند التواصل معنا. كما نجمع معلومات غير شخصية تلقائياً مثل نوع المتصفح ونظام التشغيل وعنوان IP لتحسين تجربتك.",
  },
  {
    titleEn: "How We Use Your Information",
    titleAr: "كيف نستخدم معلوماتك",
    content:
      "نستخدم معلوماتك للتواصل معك والرد على استفساراتك، وتحسين محتوى الموقع وتجربة المستخدم، وإرسال تحديثات وتنبيهات الأسعار إذا طلبتها، vàتحليل استخدام الموقع لتطوير خدماتنا.",
  },
  {
    titleEn: "Cookies and Tracking",
    titleAr: "ملفات تعريف الارتباط والتتبع",
    content:
      "نستخدم ملفات تعريف الارتباط لتحسين تجربتك على الموقع. هذه الملفات تساعدنا في تذكر تفضيلاتك وتحليل حركة المرور على الموقع. يمكنك التحكم في إعدادات ملفات تعريف الارتباط من متصفحك.",
  },
  {
    titleEn: "Data Security",
    titleAr: "أمان البيانات",
    content:
      "نتخذ تدابير أمنية مناسبة لحماية معلوماتك الشخصية من الوصول غير المصرح به أو الاستخدام أو التغيير أو الإتلاف. ومع ذلك، لا يوجد طريقة نقل عبر الإنترنت آئة بالكامل.",
  },
  {
    titleEn: "Third-Party Services",
    titleAr: "خدمات الأطراف الثالثة",
    content:
      "قد نستخدم خدمات أطراف ثالثة لتحليل البيانات وتحسين الموقع. هذه الخدمات لها سياسات خصوصية خاصة بها ولا نتحمل مسؤولية ممارساتها.",
  },
  {
    titleEn: "Your Rights",
    titleAr: "حقوقك",
    content:
      "لك الحق في الوصول إلى معلوماتك الشخصية وتعديلها أو حذفها. كما يمكنك отказ من استلام الاتصالات التسويقية في أي وقت. للتواصل بخصوص حقوقك، يرجى استخدام بيانات الاتصال المتوفرة.",
  },
  {
    titleEn: "Changes to This Policy",
    titleAr: "التغييرات على هذه السياسة",
    content:
      "نحتفظ بحق تعديل سياسة الخصوصية هذه في أي وقت. سيتم نشر أي تغييرات على هذه الصفحة. ننصح بمراجعة هذه السياسة بشكل دوري للبقاء على اطلاع.",
  },
]

export function PrivacyContent() {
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
              Privacy Policy
            </span>
            <h1 className="mt-6 text-4xl font-bold tracking-tight text-foreground sm:text-5xl">
              سياسة{" "}
              <span className="bg-gradient-to-l from-gold to-gold-dark bg-clip-text text-transparent">
                الخصوصية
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
