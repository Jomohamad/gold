"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import Link from "next/link"
import { Megaphone, ChevronDown, ChevronUp } from "lucide-react"
import { useGoldPrices } from "@/hooks/use-gold"
import { useLanguage } from "@/contexts/language-context"
import type { Announcement } from "@/types"
import { cn } from "@/lib/utils"

const DEFAULT_VISIBLE = 4

function intervalMs(enabled: boolean, settings: Record<string, string>): number {
  if (!enabled) return 0
  const raw = Number(settings.announcements_scroll_interval_value ?? "5")
  const unit = settings.announcements_scroll_interval_unit === "minutes" ? "minutes" : "seconds"
  const value = Number.isFinite(raw) && raw > 0 ? raw : 5
  return Math.round(value * (unit === "minutes" ? 60_000 : 1_000))
}

function isContentAd(ann: Announcement): boolean {
  return Boolean(
    (ann.title_ar && ann.title_ar.trim()) ||
      (ann.title_en && ann.title_en.trim()) ||
      (ann.content_ar && ann.content_ar.trim()) ||
      (ann.content_en && ann.content_en.trim())
  )
}

function localized(ann: Announcement, lang: "ar" | "en") {
  const title = (lang === "ar" ? ann.title_ar : ann.title_en) || ""
  const content = (lang === "ar" ? ann.content_ar : ann.content_en) || ""
  return { title, content }
}

function AdItem({
  ann,
  lang,
  asLink,
  className,
}: {
  ann: Announcement
  lang: "ar" | "en"
  asLink: boolean
  className?: string
}) {
  const { title, content } = localized(ann, lang)
  const clickable = asLink && isContentAd(ann)
  const inner = (
    <div
      className={cn(
        "group flex h-full min-w-0 items-center gap-3 border border-border/40 bg-card/40 p-2 transition-colors",
        clickable && "hover:border-gold/40"
      )}
    >
      {ann.image_url && (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={ann.image_url}
            alt={title || (lang === "ar" ? "إعلان" : "Advertisement")}
            className="h-12 w-12 shrink-0 rounded-md border border-border/40 object-cover"
          />
        </>
      )}
      <div className="min-w-0">
        {title ? (
          <p className="truncate text-xs font-semibold text-foreground">{title}</p>
        ) : null}
        {content ? (
          <p className="truncate text-xs text-muted-foreground">{content}</p>
        ) : !title ? (
          <p className="text-xs text-muted-foreground">
            {lang === "ar" ? "إعلان" : "Advertisement"}
          </p>
        ) : null}
      </div>
    </div>
  )
  return clickable ? (
    <Link href={`/advertisement/${ann.id}`} className={cn("block h-full", className)}>
      {inner}
    </Link>
  ) : (
    <div className={cn("h-full", className)}>{inner}</div>
  )
}

export function Advertisements() {
  const { data } = useGoldPrices()
  const { lang, t } = useLanguage()
  const [expanded, setExpanded] = useState(false)
  const trackRef = useRef<HTMLDivElement>(null)
  const stepRef = useRef(0)

  const announcements = useMemo(() => data?.announcements ?? [], [data?.announcements])
  const settings = useMemo(() => data?.settings ?? {}, [data?.settings])

  const hasMore = announcements.length > DEFAULT_VISIBLE
  const visibleAnnouncements = expanded ? announcements : announcements.slice(0, DEFAULT_VISIBLE)

  useEffect(() => {
    if (expanded) return
    const scrollEnabled = settings.announcements_scroll_enabled !== "0"
    const ms = intervalMs(scrollEnabled, settings)
    const autoScroll = scrollEnabled && visibleAnnouncements.length > 1
    if (!autoScroll || ms <= 0) {
      stepRef.current = 0
      return
    }
    const id = setInterval(() => {
      const el = trackRef.current
      const child = el?.children[stepRef.current] as HTMLElement | undefined
      if (el && child) {
        el.scrollTo({ left: child.offsetLeft, behavior: "smooth" })
      }
      stepRef.current = (stepRef.current + 1) % visibleAnnouncements.length
    }, ms)
    return () => clearInterval(id)
  }, [expanded, settings, visibleAnnouncements.length])

  if (announcements.length === 0) return null

  return (
    <section aria-label={t("advertisements.title")} className="space-y-2">
      <div className="flex items-center justify-between gap-3">
        <span className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
          <Megaphone className="size-4 text-gold" />
          {t("advertisements.title")}
        </span>
        {hasMore && (
          <button
            onClick={() => setExpanded((v) => !v)}
            className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-gold transition-colors hover:bg-gold/10"
          >
            {expanded ? (
              <>
                {t("advertisements.viewLess")}
                <ChevronUp className="size-3.5" />
              </>
            ) : (
              <>
                {t("advertisements.viewMore")}
                <ChevronDown className="size-3.5" />
              </>
            )}
          </button>
        )}
      </div>

      <div className="overflow-hidden rounded-xl border border-border/40 bg-gold/5">
        {expanded ? (
          <div className="grid gap-2 p-2 sm:grid-cols-2 lg:grid-cols-4">
            {announcements.map((ann) => (
              <AdItem key={ann.id} ann={ann} lang={lang} asLink />
            ))}
          </div>
        ) : (
          <div className="flex items-center gap-2 p-2">
            <div
              ref={trackRef}
              className="scrollbar-none flex min-w-0 flex-1 snap-x snap-mandatory items-center gap-2 overflow-x-auto"
            >
              {visibleAnnouncements.map((ann) => (
                <div
                  key={ann.id}
                  className="w-full snap-start sm:w-56 md:w-64"
                >
                  <AdItem ann={ann} lang={lang} asLink />
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  )
}
