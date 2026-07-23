"use client"

import { useState } from "react"
import { motion } from "framer-motion"
import { Mail, Phone, MapPin, Send, Clock } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"

const infoCards = [
  {
    icon: Mail,
    title: "البريد الإلكتروني",
    value: "info@dhahab.com",
    description: "راسلنا في أي وقت",
  },
  {
    icon: Phone,
    title: "الهاتف",
    value: "+20 123 456 7890",
    description: "متاحون من السبت إلى الخميس",
  },
  {
    icon: MapPin,
    title: "العنوان",
    value: "القاهرة، مصر",
    description: "شارع التحرير، وسط البلد",
  },
  {
    icon: Clock,
    title: "ساعات العمل",
    value: "9 صباحاً - 5 مساءً",
    description: "الأحد إلى الخميس",
  },
]

export function ContactContent() {
  const [submitted, setSubmitted] = useState(false)

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setSubmitted(true)
  }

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
              تواصل معنا
            </span>
            <h1 className="mt-6 text-4xl font-bold tracking-tight text-foreground sm:text-5xl">
              نحن هنا{" "}
              <span className="bg-gradient-to-l from-gold to-gold-dark bg-clip-text text-transparent">
                لمساعدتك
              </span>
            </h1>
            <p className="mx-auto mt-4 max-w-xl text-muted-foreground">
              لا تتردد في التواصل معنا لأي استفسار أو ملاحظة
            </p>
          </motion.div>
        </div>
      </section>

      <section className="px-4 pb-12 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-5xl">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {infoCards.map((card, index) => (
              <motion.div
                key={card.title}
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ duration: 0.5, delay: index * 0.1 }}
                className="glass group rounded-2xl border border-border/50 p-5 text-center transition-all duration-300 hover:border-gold/30 hover:shadow-lg hover:shadow-gold/5"
              >
                <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-gold/10 text-gold transition-colors group-hover:bg-gold/20">
                  <card.icon className="h-5 w-5" />
                </div>
                <h3 className="text-sm font-semibold text-foreground">
                  {card.title}
                </h3>
                <p className="mt-1 text-sm font-medium text-gold">
                  {card.value}
                </p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {card.description}
                </p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      <section className="px-4 pb-24 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-2xl">
          <motion.div
            initial={{ opacity: 0, y: 30 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.6 }}
            className="glass overflow-hidden rounded-2xl border border-border/50 p-6 sm:p-8"
          >
            {submitted ? (
              <div className="py-12 text-center">
                <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-gold/10 text-gold">
                  <Send className="h-6 w-6" />
                </div>
                <h3 className="text-xl font-bold text-foreground">
                  تم إرسال رسالتك بنجاح
                </h3>
                <p className="mt-2 text-muted-foreground">
                  سنتواصل معك في أقرب وقت ممكن
                </p>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-5">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label className="text-sm font-medium text-foreground">
                      الاسم
                    </label>
                    <Input
                      required
                      placeholder="اسمك الكامل"
                      className="h-10 bg-background/50"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-sm font-medium text-foreground">
                      البريد الإلكتروني
                    </label>
                    <Input
                      required
                      type="email"
                      placeholder="example@email.com"
                      className="h-10 bg-background/50"
                      dir="ltr"
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <label className="text-sm font-medium text-foreground">
                    الموضوع
                  </label>
                  <Input
                    required
                    placeholder="موضوع الرسالة"
                    className="h-10 bg-background/50"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-sm font-medium text-foreground">
                    الرسالة
                  </label>
                  <textarea
                    required
                    rows={5}
                    placeholder="اكتب رسالتك هنا..."
                    className="w-full rounded-lg border border-input bg-background/50 px-3 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none dark:bg-input/30"
                  />
                </div>
                <Button
                  type="submit"
                  className="w-full bg-gold text-black hover:bg-gold-dark sm:w-auto"
                >
                  <Send className="ml-2 h-4 w-4" />
                  إرسال الرسالة
                </Button>
              </form>
            )}
          </motion.div>
        </div>
      </section>
    </div>
  )
}
