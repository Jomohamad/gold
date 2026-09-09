"use client";

import Link from "next/link";
import { Megaphone } from "lucide-react";
import { useLanguage } from "@/contexts/language-context";
import { cn } from "@/lib/utils";
import type { Announcement } from "@/types";

export function isContentAd(ann: Announcement): boolean {
  return Boolean(
    (ann.title_ar && ann.title_ar.trim()) ||
      (ann.title_en && ann.title_en.trim()) ||
      (ann.content_ar && ann.content_ar.trim()) ||
      (ann.content_en && ann.content_en.trim())
  );
}

export function localizedTitle(ann: Announcement, lang: "ar" | "en"): string {
  return (lang === "ar" ? ann.title_ar : ann.title_en) ||
    (lang === "ar" ? ann.title_en : ann.title_ar) ||
    "";
}

export function localizedContent(ann: Announcement, lang: "ar" | "en"): string {
  return (lang === "ar" ? ann.content_ar : ann.content_en) ||
    (lang === "ar" ? ann.content_en : ann.content_ar) ||
    "";
}

export function SponsoredLabel({ className }: { className?: string }) {
  const { t } = useLanguage();
  return (
    <span
      className={cn(
        "flex items-center gap-1.5 text-[10px] font-medium tracking-wide text-muted-foreground/70",
        className
      )}
    >
      <span className="size-1.5 rounded-full bg-gold/60" />
      {t("advertisements.sponsored")}
    </span>
  );
}

export function AdvertisementCard({
  ann,
  className,
}: {
  ann: Announcement;
  className?: string;
}) {
  const { lang } = useLanguage();
  const clickable = isContentAd(ann);
  const title = localizedTitle(ann, lang);
  const content = localizedContent(ann, lang);
  const hasImage = Boolean(ann.image_url && ann.image_url.trim());

  const panel = (
    <div
      className={cn(
        "flex h-full w-full flex-col overflow-hidden rounded-2xl border border-border/40 bg-card/40 transition-colors",
        clickable && "group-hover:border-gold/40"
      )}
    >
      {hasImage ? (
        <div
          className={cn(
            "relative w-full shrink-0 overflow-hidden bg-muted",
            clickable ? "h-36 sm:h-40" : "min-h-0 flex-1"
          )}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={ann.image_url as string}
            alt={title || (lang === "ar" ? "إعلان" : "Advertisement")}
            className="h-full w-full object-cover"
          />
        </div>
      ) : (
        <div className="flex h-24 shrink-0 items-center justify-center bg-gold/10">
          <Megaphone className="size-6 text-gold" />
        </div>
      )}

      {clickable ? (
        <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-1 p-4">
          {title ? (
            <p className="truncate text-sm font-semibold text-foreground">{title}</p>
          ) : null}
          {content ? (
            <p className="line-clamp-3 text-xs leading-relaxed text-muted-foreground sm:text-sm">
              {content}
            </p>
          ) : null}
          <div className="mt-auto flex items-center justify-between gap-2 pt-2">
            <SponsoredLabel />
          </div>
        </div>
      ) : (
        <div className="flex shrink-0 items-center justify-between gap-2 border-t border-border/40 bg-card/60 px-4 py-2">
          <SponsoredLabel />
        </div>
      )}
    </div>
  );

  return clickable ? (
    <Link href={`/advertisement/${ann.id}`} className={cn("group block h-full", className)}>
      {panel}
    </Link>
  ) : (
    <div className={cn("h-full", className)}>{panel}</div>
  );
}