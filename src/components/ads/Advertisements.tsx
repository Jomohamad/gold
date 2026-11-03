"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Megaphone, ChevronLeft, ChevronRight, ArrowRight } from "lucide-react";
import { useGoldPrices } from "@/hooks/use-gold";
import { useLanguage } from "@/contexts/language-context";
import { AdvertisementCard, sortAnnouncements } from "./AdvertisementCard";
import { cn } from "@/lib/utils";

const RESTART_DELAY = 800;

function intervalMs(enabled: boolean, settings: Record<string, string>): number {
  if (!enabled) return 0;
  const raw = Number(settings.announcements_scroll_interval_value ?? "5");
  const unit = settings.announcements_scroll_interval_unit === "minutes" ? "minutes" : "seconds";
  const value = Number.isFinite(raw) && raw > 0 ? raw : 5;
  return Math.round(value * (unit === "minutes" ? 60_000 : 1_000));
}

export function Advertisements() {
  const { data } = useGoldPrices();
  const { lang, t } = useLanguage();

  const announcements = useMemo(
    () => sortAnnouncements(data?.announcements ?? []),
    [data?.announcements]
  );
  const settings = data?.settings ?? {};

  const count = announcements.length;
  const [index, setIndex] = useState(0);
  const [restartToken, setRestartToken] = useState(0);

  const viewportRef = useRef<HTMLDivElement>(null);
  const indexRef = useRef(0);
  const interactingRef = useRef(false);
  const dragRef = useRef<{ startX: number; startLeft: number } | null>(null);
  const draggedRef = useRef(false);
  const restartTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    indexRef.current = index;
  }, [index]);

  useEffect(() => {
    return () => {
      if (restartTimerRef.current) clearTimeout(restartTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (count > 0 && index >= count) {
      const el = viewportRef.current;
      if (el) el.scrollTo({ left: 0 });
    }
  }, [count, index]);

  const restartTimer = useCallback(() => {
    setRestartToken((v) => v + 1);
  }, []);

  const scrollToIndex = useCallback(
    (i: number, smooth = true) => {
      const el = viewportRef.current;
      if (!el || count === 0) return;
      const rail = el.firstElementChild;
      const firstSlide = rail?.children?.[0] as HTMLElement | undefined;
      const width = firstSlide?.clientWidth ?? el.clientWidth;
      if (width <= 0) return;
      const normalized = ((i % count) + count) % count;
      el.scrollTo({ left: normalized * width, behavior: smooth ? "smooth" : "auto" });
    },
    [count]
  );

  const ms = count > 1 ? intervalMs(settings.announcements_scroll_enabled !== "0", settings) : 0;

  useEffect(() => {
    if (ms <= 0 || count <= 1) return;
    const id = setInterval(() => {
      if (interactingRef.current) return;
      scrollToIndex(indexRef.current + 1, true);
    }, ms);
    return () => clearInterval(id);
  }, [ms, count, restartToken, scrollToIndex]);

  const handleScroll = () => {
    const el = viewportRef.current;
    if (!el || count === 0) return;
    const rail = el.firstElementChild;
    const firstSlide = rail?.children?.[0] as HTMLElement | undefined;
    const width = firstSlide?.clientWidth ?? el.clientWidth;
    if (width <= 0) return;
    const next = Math.round(el.scrollLeft / width);
    setIndex(Math.min(Math.max(next, 0), count - 1));
    if (restartTimerRef.current) clearTimeout(restartTimerRef.current);
    restartTimerRef.current = setTimeout(restartTimer, RESTART_DELAY);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    interactingRef.current = true;
    draggedRef.current = false;
    dragRef.current = {
      startX: e.clientX,
      startLeft: viewportRef.current?.scrollLeft ?? 0,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "mouse" || !dragRef.current) return;
    const el = viewportRef.current;
    if (!el) return;
    const dx = e.clientX - dragRef.current.startX;
    if (Math.abs(dx) > 6) draggedRef.current = true;
    el.scrollLeft = dragRef.current.startLeft - dx;
  };

  const handleClickCapture = (e: React.MouseEvent<HTMLDivElement>) => {
    if (draggedRef.current) {
      draggedRef.current = false;
      e.preventDefault();
      e.stopPropagation();
    }
  };

  useEffect(() => {
    const endInteraction = () => {
      dragRef.current = null;
      interactingRef.current = false;
      restartTimer();
    };
    window.addEventListener("pointerup", endInteraction);
    window.addEventListener("pointercancel", endInteraction);
    return () => {
      window.removeEventListener("pointerup", endInteraction);
      window.removeEventListener("pointercancel", endInteraction);
    };
  }, [restartTimer]);

  if (count === 0) return null;

  const safeIndex = count > 1 ? Math.min(index, count - 1) : 0;

  const renderSingle = (
    <div className="mx-auto w-full max-w-2xl">
      <AdvertisementCard ann={announcements[0]} />
    </div>
  );

  const renderCarousel = (
    <div className="relative mx-auto w-full max-w-2xl">
      <div
        ref={viewportRef}
        dir="ltr"
        className="group scrollbar-none relative snap-x snap-mandatory overflow-x-auto overscroll-x-contain rounded-2xl border border-border bg-[var(--apple-paper-frost)]"
        onScroll={handleScroll}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onClickCapture={handleClickCapture}
      >
        <div className="flex items-start">
          {announcements.map((ann) => (
            <div key={ann.id} dir={lang} className="w-full shrink-0 snap-start px-1">
              <AdvertisementCard ann={ann} />
            </div>
          ))}
        </div>

        {count > 1 && (
          <>
            <button
              type="button"
              aria-label={t("advertisements.prev")}
              onClick={() => {
                scrollToIndex(indexRef.current - 1, true);
                restartTimer();
              }}
              className="absolute start-2 top-1/2 z-10 -translate-y-1/2 rounded-full border border-border bg-black/40 p-1.5 text-white opacity-0 backdrop-blur-sm transition-opacity group-hover:opacity-100 focus-visible:opacity-100 max-md:opacity-100"
            >
              <ChevronLeft className="size-4 rtl:rotate-180" />
            </button>
            <button
              type="button"
              aria-label={t("advertisements.next")}
              onClick={() => {
                scrollToIndex(indexRef.current + 1, true);
                restartTimer();
              }}
              className="absolute end-2 top-1/2 z-10 -translate-y-1/2 rounded-full border border-border bg-black/40 p-1.5 text-white opacity-0 backdrop-blur-sm transition-opacity group-hover:opacity-100 focus-visible:opacity-100 max-md:opacity-100"
            >
              <ChevronRight className="size-4 rtl:rotate-180" />
            </button>
          </>
        )}
      </div>

      {count > 1 && (
        <div className="mt-2 flex items-center justify-center gap-1.5" role="tablist" aria-label={t("advertisements.title")}>
          {announcements.map((ann, i) => (
            <button
              key={ann.id}
              type="button"
              aria-label={`${t("advertisements.title")} ${i + 1}`}
              aria-current={i === safeIndex ? "true" : undefined}
              onClick={() => {
                scrollToIndex(i, true);
                restartTimer();
              }}
              className={cn(
                "h-1.5 rounded-full transition-all",
                i === safeIndex ? "w-5 bg-[var(--apple-blue)]" : "w-1.5 bg-muted-foreground/30 hover:bg-muted-foreground/50"
              )}
            />
          ))}
        </div>
      )}
    </div>
  );

  return (
    <section aria-label={t("advertisements.title")} className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <span className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
          <Megaphone className="size-4 text-[var(--apple-blue)]" />
          {t("advertisements.title")}
        </span>
        {count > 1 && (
          <Link
            href="/advertisements"
            className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-[var(--apple-blue)] transition-colors hover:bg-secondary"
          >
            {t("advertisements.viewMore")}
            <ArrowRight className="size-3.5 rtl:rotate-180" />
          </Link>
        )}
      </div>

      {count > 1 ? renderCarousel : renderSingle}
    </section>
  );
}