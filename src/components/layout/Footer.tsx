"use client"

import Link from "next/link"
import { Coins, Mail, MapPin, Globe, Share, Play } from "lucide-react"
import { X } from "lucide-react"

const socialLinks = [
  { platform: "Instagram", href: "https://www.instagram.com/im_notxyter?igsh=azJmZXN0cnZ1YWdz", icon: Globe },
  { platform: "Facebook", href: "#", icon: Share },
  { platform: "YouTube", href: "#", icon: Play },
  { platform: "X", href: "#", icon: X },
]

const quickLinks = [
  { href: "/", label: "الرئيسية" },
  { href: "/charts", label: "الرسوم البيانية" },
  { href: "/calculators", label: "الحاسبات" },
  { href: "/news", label: "الأخبار" },
  { href: "/compare", label: "المقارنة" },
]

const legalLinks = [
  { href: "/privacy", label: "سياسة الخصوصية" },
  { href: "/terms", label: "الشروط والأحكام" },
  { href: "/contact", label: "تواصل معنا" },
]

export function Footer() {
  return (
    <footer className="relative border-t border-border bg-card">
      <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-l from-transparent via-gold/50 to-transparent" />

      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-4">
            <Link href="/" className="flex items-center gap-2.5">
              <div className="flex size-9 items-center justify-center rounded-xl bg-gold/10 text-gold">
                <Coins className="size-5" />
              </div>
              <span className="text-lg font-bold text-foreground">ذهب</span>
            </Link>
            <p className="text-sm leading-relaxed text-muted-foreground">
              منصتك المتكاملة لمتابعة أسعار الذهب في مصر لحظة بلحظة. أسعار
              دقيقة، تحليلات متقدمة، وأدوات ذكية لمساعدتك في اتخاذ قراراتك
              الاستثمارية.
            </p>
          </div>

          <div>
            <h3 className="mb-4 text-sm font-semibold text-foreground">
              روابط سريعة
            </h3>
            <ul className="space-y-2.5">
              {quickLinks.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className="text-sm text-muted-foreground transition-colors hover:text-gold"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h3 className="mb-4 text-sm font-semibold text-foreground">
              قانوني
            </h3>
            <ul className="space-y-2.5">
              {legalLinks.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className="text-sm text-muted-foreground transition-colors hover:text-gold"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h3 className="mb-4 text-sm font-semibold text-foreground">
              تابعنا
            </h3>
            <ul className="space-y-3">
              {socialLinks.map((social) => {
                const Icon = social.icon
                return (
                  <li key={social.platform}>
                    <a
                      href={social.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-2.5 text-sm text-muted-foreground transition-colors hover:text-gold"
                    >
                      <Icon className="size-4 shrink-0 text-gold" />
                      <span>{social.platform}</span>
                    </a>
                  </li>
                )
              })}
            </ul>
            <div className="mt-4 space-y-2">
              <li className="flex items-center gap-2.5 text-sm text-muted-foreground list-none">
                <Mail className="size-4 shrink-0 text-gold" />
                <span>abdoskn458@gmail.com</span>
              </li>
              <li className="flex items-start gap-2.5 text-sm text-muted-foreground list-none">
                <MapPin className="size-4 shrink-0 text-gold" />
                <span>كفر الشيخ، مصر</span>
              </li>
            </div>
          </div>
        </div>

        <div className="mt-10 border-t border-border pt-6">
          <div className="flex flex-col items-center justify-between gap-3 sm:flex-row">
            <p className="text-xs text-muted-foreground">
              © {new Date().getFullYear()} ذهب. جميع الحقوق محفوظة.
            </p>
            <p className="text-xs text-muted-foreground/60">
              الأسعار لأغراض إعلامية فقط ولا تُعتبر نصيحة مالية.
            </p>
          </div>
        </div>
      </div>
    </footer>
  )
}
