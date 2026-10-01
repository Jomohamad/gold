"use client"

import { useState } from "react"
import { motion } from "framer-motion"
import { Mail, MapPin, Send, Clock, ExternalLink, Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { TurnstileWidget } from "@/components/turnstile/TurnstileWidget"
import { useLanguage } from "@/contexts/language-context"
import { SUGGESTION_CONTENT_MAX, AUTHOR_NAME_MAX } from "@/lib/community"
import { CONTACT_PAGE } from "@/lib/page-content"
import { usePageContent, type PageFieldValue } from "@/hooks/use-page-content"
import api from "@/lib/api"
import toast from "react-hot-toast"

function InstagramIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
      <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
      <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
    </svg>
  )
}

export function ContactContent({ fields }: { fields: PageFieldValue[] | null }) {
  const { lang } = useLanguage()
  const { get } = usePageContent(CONTACT_PAGE, fields)
  const [submitted, setSubmitted] = useState(false)
  const [name, setName] = useState("")
  const [subject, setSubject] = useState("")
  const [message, setMessage] = useState("")
  const [turnstileToken, setTurnstileToken] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const turnstileConfigured = Boolean(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY)

  // The contact details are managed from Admin → Pages, so the handles, email
  // address and descriptive text can all be updated without a code change.
  const email = get("email", lang)
  const instagramHandle = get("instagramHandle", lang)
  const instagramUrl = get("instagramUrl", lang)

  const infoCards = [
    {
      icon: InstagramIcon,
      title: lang === "ar" ? "انستجرام" : "Instagram",
      value: instagramHandle,
      description: get("instagramDesc", lang),
      href: instagramUrl || undefined,
    },
    {
      icon: Mail,
      title: lang === "ar" ? "البريد الإلكتروني" : "Email",
      value: email,
      description: get("emailDesc", lang),
      href: email ? `mailto:${email}` : undefined,
    },
    {
      icon: MapPin,
      title: lang === "ar" ? "العنوان" : "Address",
      value: get("addressValue", lang),
      description: get("addressStreet", lang),
    },
    {
      icon: Clock,
      title: lang === "ar" ? "ساعات العمل" : "Working Hours",
      value: get("hoursValue", lang),
      description: get("hoursDesc", lang),
    },
  ]

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()

    if (!name.trim()) {
      toast.error(lang === "ar" ? "الاسم مطلوب" : "Name is required")
      return
    }
    if (message.trim().length < 5) {
      toast.error(
        lang === "ar" ? "يرجى كتابة رسالتك أولاً" : "Please write your message first",
      )
      return
    }
    if (turnstileConfigured && !turnstileToken) {
      toast.error(
        lang === "ar"
          ? "يرجى إكمال التحقق البشري"
          : "Please complete human verification",
      )
      return
    }

    setSubmitting(true)
    try {
      const subjectLine = subject.trim()
      const body = subjectLine
        ? `${subjectLine}\n\n${message.trim()}`
        : message.trim()

      await api.post("/suggestions", {
        content: body.slice(0, SUGGESTION_CONTENT_MAX),
        author_name: name.trim().slice(0, AUTHOR_NAME_MAX),
        turnstileToken,
      })
      setSubmitted(true)
      toast.success(
        lang === "ar"
          ? "شكراً لك! تم إرسال رسالتك"
          : "Thank you! Your message has been sent.",
      )
    } catch (error: unknown) {
      const msg =
        (error as { response?: { data?: { error?: string } } })?.response?.data
          ?.error ||
        (lang === "ar"
          ? "تعذر الإرسال. حاول مرة أخرى لاحقاً"
          : "Could not send. Try again later.")
      toast.error(msg)
    } finally {
      setSubmitting(false)
    }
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
              {(lang === "ar" ? "تواصل معنا" : "Contact Us")}
            </span>
            <h1 className="mt-6 text-4xl font-bold tracking-tight text-foreground sm:text-5xl">
              {get("heroTitle", lang)}{" "}
              <span className="bg-gradient-to-l from-gold to-gold-dark bg-clip-text text-transparent">
                {get("heroHighlight", lang)}
              </span>
            </h1>
            <p className="mx-auto mt-4 max-w-xl text-muted-foreground">
              {get("heroSubtitle", lang)}
            </p>
          </motion.div>
        </div>
      </section>

      <section className="px-4 pb-12 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-5xl">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {infoCards.map((card, index) => {
              const CardWrapper = card.href ? "a" : "div"
              const cardProps = card.href
                ? { href: card.href, target: "_blank", rel: "noopener noreferrer" }
                : {}
              return (
                <motion.div
                  key={card.title}
                  initial={{ opacity: 0, y: 20 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true }}
                  transition={{ duration: 0.5, delay: index * 0.1 }}
                >
                  <CardWrapper
                    {...cardProps}
                    className="glass group block rounded-2xl border border-border/50 p-5 text-center transition-all duration-300 hover:border-gold/30 hover:shadow-lg hover:shadow-gold/5"
                  >
                    <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-gold/10 text-gold transition-colors group-hover:bg-gold/20">
                      <card.icon className="h-5 w-5" />
                    </div>
                    <h3 className="text-sm font-semibold text-foreground">
                      {card.title}
                    </h3>
                    <p className="mt-1 text-sm font-medium text-gold">
                      {card.value}
                      {card.href && <ExternalLink className="mr-1 inline h-3 w-3" />}
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {card.description}
                    </p>
                  </CardWrapper>
                </motion.div>
              )
            })}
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
                  {get("successTitle", lang)}
                </h3>
                <p className="mt-2 text-muted-foreground">
                  {get("successDesc", lang)}
                </p>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-5">
                <div className="space-y-1.5">
                  <label className="text-sm font-medium text-foreground">
                    {get("name", lang)}
                  </label>
                  <Input
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={get("namePlaceholder", lang)}
                    className="h-10 bg-background/50"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-sm font-medium text-foreground">
                    {get("subject", lang)}
                  </label>
                  <Input
                    required
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder={get("subjectPlaceholder", lang)}
                    className="h-10 bg-background/50"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-sm font-medium text-foreground">
                    {get("message", lang)}
                  </label>
                  <textarea
                    required
                    rows={5}
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder={get("messagePlaceholder", lang)}
                    className="w-full rounded-lg border border-input bg-background/50 px-3 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none dark:bg-input/30"
                  />
                </div>
                {turnstileConfigured && (
                  <TurnstileWidget
                    onVerify={setTurnstileToken}
                    onExpire={() => setTurnstileToken("")}
                    language={lang}
                  />
                )}
                <Button
                  type="submit"
                  disabled={submitting}
                  className="w-full bg-gold text-black hover:bg-gold-dark sm:w-auto"
                >
                  {submitting ? (
                    <Loader2 className="ml-2 h-4 w-4 animate-spin" />
                  ) : (
                    <Send className="ml-2 h-4 w-4" />
                  )}
                  {get("submit", lang)}
                </Button>
              </form>
            )}
          </motion.div>
        </div>
      </section>
    </div>
  )
}
