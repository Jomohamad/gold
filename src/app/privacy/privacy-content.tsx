"use client"

import { motion } from "framer-motion"
import { useLanguage } from "@/contexts/language-context"

const sections = [
  {
    titleEn: "Information We Collect",
    titleAr: "المعلومات التي نجمعها",
    contentAr: "نجمع الاسم والرسالة التي تكتبها في نموذج \"اتصل بنا\". كما نجمع معلومات غير شخصية تلقائياً مثل نوع المتصفح ونظام التشغيل وعنوان IP لتحسين تجربتك.",
    contentEn: "We collect the name and message you submit through our contact form. We also automatically collect non-personal information such as browser type, operating system, and IP address to improve your experience.",
  },
  {
    titleEn: "How We Use Your Information",
    titleAr: "كيف نستخدم معلوماتك",
    contentAr: "نستخدم معلوماتك للتواصل معك والرد على استفساراتك، وتحسين محتوى الموقع وتجربة المستخدم، وإرسال تحديثات وتنبيهات الأسعار إذا طلبتها، وتحليل استخدام الموقع لتطوير خدماتنا.",
    contentEn: "We use your information to communicate with you and respond to your inquiries, improve website content and user experience, send updates and price alerts if requested, and analyze website usage to develop our services.",
  },
  {
    titleEn: "Cookies and Tracking",
    titleAr: "ملفات تعريف الارتباط والتتبع",
    contentAr: "نستخدم ملفات تعريف الارتباط لتحسين تجربتك على الموقع. هذه الملفات تساعدنا في تذكر تفضيلاتك وتحليل حركة المرور على الموقع. يمكنك التحكم في إعدادات ملفات تعريف الارتباط من متصفحك.",
    contentEn: "We use cookies to improve your experience on the website. These files help us remember your preferences and analyze website traffic. You can control cookie settings from your browser.",
  },
  {
    titleEn: "Advertising and Google AdSense",
    titleAr: "الإعلانات و Google AdSense",
    contentAr: "يعرض هذا الموقع إعلانات عبر شبكة Google AdSense. وقد تستخدم Google وأقراصها ملفات تعريف ارتباط (Cookies) لعرض إعلانات بناءً على زياراتك السابقة لموقعنا أو لمواقع أخرى. يمكنك إلغاء الاشتراك في الإعلانات المخصصة من إعدادات إعلانات Google، أو تعطيل ملفات AdSense عبر إعدادات ملفات تعريف الارتباط في متصفحك.",
    contentEn: "This site displays advertisements through the Google AdSense network. Google and its partners may use cookies to serve ads based on your prior visits to this or other websites. You can opt out of personalized advertising via Google Ads Settings, or disable AdSense cookies through your browser's cookie settings.",
  },
  {
    titleEn: "Data Security",
    titleAr: "أمان البيانات",
    contentAr: "نتخذ تدابير أمنية مناسبة لحماية معلوماتك الشخصية من الوصول غير المصرح به أو الاستخدام أو التغيير أو الإتلاف. ومع ذلك، لا يوجد طريقة نقل عبر الإنترنت آمنة بالكامل.",
    contentEn: "We take appropriate security measures to protect your personal information from unauthorized access, use, alteration, or destruction. However, no method of transmission over the Internet is 100% secure.",
  },
  {
    titleEn: "Third-Party Services",
    titleAr: "خدمات الأطراف الثالثة",
    contentAr: "نستخدم خدمات أطراف ثالثة لعرض الإعلانات وتحسين الموقع، منها Google AdSense وCloudflare. هذه الخدمات لها سياسات خصوصية خاصة بها ولا نتحمل مسؤولية ممارساتها.",
    contentEn: "We use third-party services to serve advertising and improve the site, including Google AdSense and Cloudflare. These services have their own privacy policies, and we are not responsible for their practices.",
  },
  {
    titleEn: "Your Rights",
    titleAr: "حقوقك",
    contentAr: "لك الحق في الوصول إلى معلوماتك الشخصية وتعديلها أو حذفها. كما يمكنك отказ من استلام الاتصالات التسويقية في أي وقت. للتواصل بخصوص حقوقك، يرجى استخدام بيانات الاتصال المتوفرة.",
    contentEn: "You have the right to access, modify, or delete your personal information. You can also opt out of receiving marketing communications at any time. To contact us regarding your rights, please use the available contact information.",
  },
  {
    titleEn: "Changes to This Policy",
    titleAr: "التغييرات على هذه السياسة",
    contentAr: "نحتفظ بحق تعديل سياسة الخصوصية هذه في أي وقت. سيتم نشر أي تغييرات على هذه الصفحة. ننصح بمراجعة هذه السياسة بشكل دوري للبقاء على اطلاع.",
    contentEn: "We reserve the right to modify this privacy policy at any time. Any changes will be posted on this page. We recommend reviewing this policy periodically to stay informed.",
  },
]

export function PrivacyContent() {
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
              {t("privacy.badge")}
            </span>
            <h1 className="mt-6 text-4xl font-bold tracking-tight text-foreground sm:text-5xl">
              {t("privacy.title")}
            </h1>
            <p className="mx-auto mt-4 max-w-xl text-muted-foreground">
              {t("privacy.lastUpdated")}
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
