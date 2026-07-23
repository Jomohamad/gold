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

const features = [
  {
    icon: TrendingUp,
    title: "أسعار لحظية",
    description: "متابعة أسعار الذهب في مصر بشكل مباشر ودقيق كل دقيقة",
  },
  {
    icon: Shield,
    title: "موثوقية عالية",
    description: "بيانات مأخوذة من مصادر رسمية وموثوقة في سوق الذهب المصري",
  },
  {
    icon: Bell,
    title: "تنبيهات ذكية",
    description: "احصل على تنبيهات فورية عند وصول الذهب للسعر المستهدف",
  },
  {
    icon: BarChart3,
    title: "تحليلات متقدمة",
    description: "رسوم بيانية وإحصائيات تساعدك على اتخاذ قرارات أفضل",
  },
  {
    icon: Coins,
    title: "حاسبة الذهب",
    description: "احسب قيمة ذهبك بسهولة بجميع العيارات والعملات",
  },
  {
    icon: Globe,
    title: "دعم متعدد العملات",
    description: "تتبع الأسعار بالجنيه المصري والدولار والريال واليورو",
  },
]

export function AboutContent() {
  return (
    <div className="min-h-screen">
      <section className="relative overflow-hidden px-4 py-24 sm:px-6 lg:px-8">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(251,191,36,0.08),transparent_60%)]" />
        <div className="relative mx-auto max-w-5xl text-center">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6 }}
          >
            <span className="mb-4 inline-block rounded-full border border-gold/20 bg-gold/10 px-4 py-1.5 text-sm font-medium text-gold">
              من نحن
            </span>
            <h1 className="mt-6 text-4xl font-bold tracking-tight text-foreground sm:text-5xl lg:text-6xl">
              منصة{" "}
              <span className="bg-gradient-to-l from-gold to-gold-dark bg-clip-text text-transparent">
                ذهب
            </span>
            </h1>
          </motion.div>

          <motion.p
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.2 }}
            className="mx-auto mt-6 max-w-2xl text-lg leading-relaxed text-muted-foreground"
          >
            نقدم لكم منصة ذهب - بوابتك الرقمية لعالم الذهب في مصر. نسعى لتوفير
            أدق وأحدث الأسعار لحظة بلحظة، مع أدوات ذكية تساعدك على اتخاذ أفضل
            القرارات الاستثمارية في سوق الذهب.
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
                className="glass group relative overflow-hidden rounded-2xl border border-border/50 p-6 transition-all duration-300 hover:border-gold/30 hover:shadow-lg hover:shadow-gold/5"
              >
                <div className="absolute -top-12 -left-12 h-32 w-32 rounded-full bg-gold/5 transition-all duration-500 group-hover:scale-150 group-hover:bg-gold/10" />
                <div className="relative">
                  <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-gold/10 text-gold transition-colors group-hover:bg-gold/20">
                    <feature.icon className="h-6 w-6" />
                  </div>
                  <h3 className="mb-2 text-lg font-semibold text-foreground">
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
            className="glass relative overflow-hidden rounded-3xl border border-border/50 p-10 text-center sm:p-14"
          >
            <div className="pointer-events-none absolute -top-20 -right-20 h-60 w-60 rounded-full bg-gold/5" />
            <div className="pointer-events-none absolute -bottom-20 -left-20 h-60 w-60 rounded-full bg-gold/5" />
            <div className="relative">
              <h2 className="text-2xl font-bold text-foreground sm:text-3xl">
                رؤيتنا
              </h2>
              <p className="mx-auto mt-4 max-w-2xl text-muted-foreground leading-relaxed">
                أن نكون المنصة الرقمية الأولى في مصر والشرق الأوسط لتقديم
                معلومات الذهب الشاملة والدقيقة، مما يمكّن المستثمرين والمواطنين
                من اتخاذ قرارات مدروسة وواعية حول استثماراتهم في الذهب.
              </p>
            </div>
          </motion.div>
        </div>
      </section>
    </div>
  )
}
