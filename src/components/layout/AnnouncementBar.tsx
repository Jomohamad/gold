"use client"

import { useEffect, useMemo, useRef } from "react"
import { Megaphone } from "lucide-react"
import { useGoldPrices } from "@/hooks/use-gold"
import { useLanguage } from "@/contexts/language-context"
import type { Announcement } from "@/types"

function intervalMs(enabled: boolean, settings: Record<string, string>): number {
  if (!enabled) return 0
  const raw = Number(settings.announcements_scroll_interval_value ?? "5")
  const unit = settings.announcements_scroll_interval_unit === "minutes" ? "minutes" : "seconds"
  const value = Number.isFinite(raw) && raw > 0 ? raw : 5
  return Math.round(value * (unit === "minutes" ? 60_000 : 1_000))
}

function AnnouncementItem({
  ann,
  lang,
  showImage,
}: {
  ann: Announcement
  lang: "ar" | "en"
  showImage: boolean
}) {
  const title = lang === "ar" ? ann.title_ar : ann.title_en
  const content = lang === "ar" ? ann.content_ar : ann.content_en
  return (
    <div className="flex min-w-0 flex-1 items-center gap-3">
      {showImage && ann.image_url ? (
        <img
          src={ann.image_url}
          alt={title}
          className="h-9 w-9 shrink-0 rounded-lg border border-border object-cover"
        />
      ) : null}
      <div className="min-w-0">
        <span className="rounded bg-gold/15 px-1.5 py-0.5 text-xs font-semibold text-gold">
          {title}
        </span>
        {content ? (
          <span className="ml-2 text-xs text-muted-foreground md:text-sm">{content}</span>
        ) : null}
      </div>
    </div>
  )
}

export function AnnouncementBar() {
  const { data } = useGoldPrices()
  const { lang } = useLanguage()

  const announcements = useMemo(() => data?.announcements ?? [], [data?.announcements])
  const settings = useMemo(() => data?.settings ?? {}, [data?.settings])

  const scrollEnabled = settings.announcements_scroll_enabled !== "0"
  const ms = intervalMs(scrollEnabled, settings)
  const autoScroll = scrollEnabled && announcements.length > 1

  const trackRef = useRef<HTMLDivElement>(null)
  const stepRef = useRef(0)

  useEffect(() => {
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
      stepRef.current = (stepRef.current + 1) % announcements.length
    }, ms)
    return () => clearInterval(id)
  }, [autoScroll, ms, announcements.length])

  if (announcements.length === 0) return null

  if (!autoScroll) {
    return (
      <div className="border-b border-border bg-gold/5">
        <div className="mx-auto flex w-full max-w-7xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-2">
          {announcements.map((ann) => (
            <AnnouncementItem key={ann.id} ann={ann} lang={lang} showImage />
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className="border-b border-border bg-gold/5">
      <div className="mx-auto flex w-full max-w-7xl items-center gap-4 px-4 py-2">
        <span className="flex shrink-0 items-center gap-1.5 text-xs font-semibold text-gold">
          <Megaphone className="size-4" />
        </span>
        <div
          ref={trackRef}
          className="scrollbar-none flex flex-1 snap-x snap-mandatory items-center gap-x-6 overflow-x-auto"
        >
          {announcements.map((ann, i) => (
            <div key={ann.id} className="snap-start" data-step={i}>
              <AnnouncementItem ann={ann} lang={lang} showImage />
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}