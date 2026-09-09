"use client"

import { useState } from "react"
import Link from "next/link"
import { Megaphone, ChevronDown, ChevronUp } from "lucide-react"
import { useGoldPrices } from "@/hooks/use-gold"
import { useLanguage } from "@/contexts/language-context"
import type { Announcement } from "@/types"
import { cn } from "@/lib/utils"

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

function Banner({
  ann,
  lang,
  compact = false,
}: {
  ann: Announcement
  lang: "ar" | "en"
  compact?: boolean
}) {
  const { title, content } = localized(ann, lang)
  const clickable = isContentAd(ann)
  const badge = lang === "ar" ? "إعلان ممول" : "Sponsored"

  const panel = (
    <div
      className={cn(
        "relative h-full w-full overflow-hidden rounded-2xl border border-border/40 bg-card/40 transition-colors",
        clickable && "group-hover:border-gold/40"
      )}
    >
      {ann.image_url && ann.image_url.trim() ? (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={ann.image_url}
            alt={title || badge}
            className="h-full w-full object-cover"
          />
          <span className="absolute left-3 top-3 rounded-md bg-black/50 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur-sm">
            {badge}
          </span>
          {(title || content) && (
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 via-black/30 to-transparent p-4 pt-10">
              {title ? (
                <p className="text-sm font-bold text-white sm:text-base">{title}</p>
              ) : null}
              {content ? (
                <p className="mt-0.5 line-clamp-2 text-xs text-white/85 sm:text-sm">
                  {content}
                </p>
              ) : null}
            </div>
          )}
        </>
      ) : (
        <div className="flex h-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-gold/15 to-gold/5 p-6 text-center">
          <Megaphone className="size-6 text-gold" />
          {title ? <p className="font-semibold text-foreground">{title}</p> : null}
          {content ? (
            <p className="line-clamp-3 text-xs text-muted-foreground sm:text-sm">
              {content}
            </p>
          ) : null}
          {!title && !content ? (
            <p className="text-xs text-muted-foreground">
              {lang === "ar" ? "إعلان" : "Advertisement"}
            </p>
          ) : null}
        </div>
      )}
    </div>
  )

  const wrapper = cn("group", compact ? "h-40" : "h-44 sm:h-56")
  return clickable ? (
    <Link href={`/advertisement/${ann.id}`} className={wrapper}>
      {panel}
    </Link>
  ) : (
    <div className={wrapper}>{panel}</div>
  )
}

export function Advertisements() {
  const { data } = useGoldPrices()
  const { lang, t } = useLanguage()
  const [expanded, setExpanded] = useState(false)

  const announcements = data?.announcements ?? []
  if (announcements.length === 0) return null

  const featured = announcements[0]
  const rest = announcements.slice(1)
  const hasMore = rest.length > 0

  return (
    <section aria-label={t("advertisements.title")} className="space-y-3">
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

      {expanded ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {announcements.map((ann) => (
            <Banner key={ann.id} ann={ann} lang={lang} compact />
          ))}
        </div>
      ) : (
        <Banner ann={featured} lang={lang} />
      )}
    </section>
  )
}