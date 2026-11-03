"use client";

import Link from "next/link";
import { Megaphone } from "lucide-react";
import { useLanguage } from "@/contexts/language-context";
import { cn } from "@/lib/utils";
import { trackEvent } from "@/lib/analytics";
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

export function sortAnnouncements(list: Announcement[]): Announcement[] {
  return [...list].sort((a, b) => {
    const priority = (Number(a.priority) || 0) - (Number(b.priority) || 0);
    if (priority !== 0) return priority;
    const created = (a.created_at || "").localeCompare(b.created_at || "");
    if (created !== 0) return created;
    return a.id - b.id;
  });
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
      <span className="size-1.5 rounded-full bg-[var(--apple-blue)]/60" />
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
  const alt = title || (lang === "ar" ? "إعلان" : "Advertisement");
  const hasImage = Boolean(ann.image_url && ann.image_url.trim());

  const panel = (
    <div className="flex h-full w-full flex-col overflow-hidden rounded-2xl border border-border bg-card transition-colors">
      {hasImage ? (
        <div className="relative aspect-[16/5] w-full overflow-hidden bg-muted">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={ann.image_url as string}
            alt={alt}
            className="h-full w-full object-contain"
          />
        </div>
      ) : (
        <div className="flex aspect-[16/5] w-full items-center justify-center bg-secondary">
          <Megaphone className="size-6 text-[var(--apple-blue)]" />
        </div>
      )}
      <div className="flex shrink-0 items-center justify-between gap-2 border-t border-border bg-card px-4 py-2">
        <SponsoredLabel />
      </div>
    </div>
  );

  return clickable ? (
    <Link
      href={`/advertisement/${ann.id}`}
      className={cn("group block h-full", className)}
      onClick={() => {
        // A real click on a promoted listing, which is what the dashboard
        // counts as an ad click.
        trackEvent({
          name: "ad_click",
          path: "/advertisements",
          meta: { ad: `announcement_${ann.id}`, id: ann.id },
        });
      }}
    >
      {panel}
    </Link>
  ) : (
    <div className={cn("h-full", className)}>{panel}</div>
  );
}