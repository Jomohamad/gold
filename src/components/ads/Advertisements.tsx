"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Megaphone, ChevronLeft, ChevronRight, ArrowRight } from "lucide-react";
import { useGoldPrices } from "@/hooks/use-gold";
import { useLanguage } from "@/contexts/language-context";
import { AdvertisementCard } from "./AdvertisementCard";
import { cn } from "@/lib/utils";

const SLIDE_HEIGHT = "h-60 sm:h-72";

function intervalMs(enabled: boolean, settings: Record<string, string>): number {
  if (!enabled) return 0;
  const raw = Number(settings.announcements_scroll_interval_value ?? "5");
  const unit = settings.announcements_scroll_interval_unit === "minutes" ? "minutes" : "seconds";
  const value = Number.isFinite(raw) && raw > 0 ? raw : 5;
  return Math.round(value * (unit === "minutes" ? 60_000 : 1_000));
}

export function Advertisements() {
  const { data } = useGoldPrices();
  const { t } = useLanguage();

  const announcements = data?.announcements ?? [];
  const settings = data?.settings ?? {};

  const count = announcements.length;
  const [index, setIndex] = useState(0);
  const [slideW, setSlideW] = useState(0);
  const [paused, setPaused] = useState(false);
  const [restartToken, setRestartToken] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [dragOff, setDragOff] = useState(0);

  const indexRef = useRef(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const dragStartRef = useRef<number | null>(null);
  const draggedRef = useRef(false);

  useEffect(() => {
    indexRef.current = index;
  }, [index]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => setSlideW(el.clientWidth);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (count > 0 && index >= count) setIndex(0);
  }, [count, index]);

  const goTo = useCallback(
    (i: number) => {
      if (count === 0) return;
      const next = ((i % count) + count) % count;
      setIndex(next);
    },
    [count]
  );

  const restartTimer = useCallback(() => {
    setRestartToken((v) => v + 1);
  }, []);

  const ms = count > 1 ? intervalMs(settings.announcements_scroll_enabled !== "0", settings) : 0;

  useEffect(() => {
    if (ms <= 0 || count <= 1 || paused) return;
    const id = setInterval(() => {
      goTo(indexRef.current + 1);
    }, ms);
    return () => clearInterval(id);
  }, [ms, count, paused, restartToken, goTo]);

  const startDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    dragStartRef.current = e.clientX;
    draggedRef.current = false;
    setDragOff(0);
    setDragging(true);
    restartTimer();
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const moveDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragStartRef.current === null) return;
    const dx = e.clientX - dragStartRef.current;
    setDragOff(dx);
    if (Math.abs(dx) > 6) draggedRef.current = true;
  };

  const endDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragStartRef.current === null) return;
    const dx = e.clientX - dragStartRef.current;
    dragStartRef.current = null;
    const threshold = Math.max(30, slideW * 0.25);
    if (Math.abs(dx) >= threshold) {
      goTo(indexRef.current + (dx > 0 ? -1 : 1));
    }
    setDragging(false);
    setDragOff(0);
    restartTimer();
    window.setTimeout(() => {
      draggedRef.current = false;
    }, 0);
  };

  const cancelDrag = () => {
    dragStartRef.current = null;
    setDragging(false);
    setDragOff(0);
  };

  if (count === 0) return null;

  const x = dragging ? -index * slideW + dragOff : -index * slideW;

  const renderSingle = (
    <AdvertisementCard ann={announcements[0]} className={SLIDE_HEIGHT} />
  );

  const renderCarousel = (
    <div
      className="relative"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => {
        setPaused(false);
        restartTimer();
      }}
    >
      <div
        ref={containerRef}
        className="group relative touch-pan-y overflow-hidden rounded-2xl border border-border/40 bg-gold/5"
      >
        <div
          className="flex cursor-grab select-none items-stretch active:cursor-grabbing"
          style={{
            transform: `translateX(${x}px)`,
            transition: dragging || dragOff !== 0 ? "none" : "transform 0.5s cubic-bezier(0.25, 0.46, 0.45, 0.94)",
            willChange: "transform",
          }}
          onPointerDown={startDrag}
          onPointerMove={moveDrag}
          onPointerUp={endDrag}
          onPointerCancel={cancelDrag}
          onClickCapture={(e) => {
            if (draggedRef.current) {
              e.preventDefault();
              e.stopPropagation();
            }
          }}
        >
          {announcements.map((ann) => (
            <div key={ann.id} className={cn("w-full shrink-0 px-1", SLIDE_HEIGHT)}>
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
                goTo(indexRef.current - 1);
                restartTimer();
              }}
              className="absolute start-2 top-1/2 z-10 -translate-y-1/2 rounded-full border border-border/50 bg-black/40 p-1.5 text-white opacity-0 backdrop-blur-sm transition-opacity group-hover:opacity-100 focus-visible:opacity-100 max-md:opacity-100"
            >
              <ChevronLeft className="size-4 rtl:rotate-180" />
            </button>
            <button
              type="button"
              aria-label={t("advertisements.next")}
              onClick={() => {
                goTo(indexRef.current + 1);
                restartTimer();
              }}
              className="absolute end-2 top-1/2 z-10 -translate-y-1/2 rounded-full border border-border/50 bg-black/40 p-1.5 text-white opacity-0 backdrop-blur-sm transition-opacity group-hover:opacity-100 focus-visible:opacity-100 max-md:opacity-100"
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
              aria-current={i === index ? "true" : undefined}
              onClick={() => {
                goTo(i);
                restartTimer();
              }}
              className={cn(
                "h-1.5 rounded-full transition-all",
                i === index ? "w-5 bg-gold" : "w-1.5 bg-muted-foreground/30 hover:bg-muted-foreground/50"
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
          <Megaphone className="size-4 text-gold" />
          {t("advertisements.title")}
        </span>
        {count > 1 && (
          <Link
            href="/advertisements"
            className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-gold transition-colors hover:bg-gold/10"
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