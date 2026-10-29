"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowUpRight, Loader2, Search, X } from "lucide-react";
import { useLanguage } from "@/contexts/language-context";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface SearchItem {
  id: string;
  label_ar: string;
  label_en: string;
  subtitle_ar?: string;
  subtitle_en?: string;
  href: string;
  meta?: string;
}

interface SearchGroup {
  type: string;
  label_ar: string;
  label_en: string;
  items: SearchItem[];
}

const QUICK_LINKS: SearchItem[] = [
  {
    id: "quick-gold",
    label_ar: "أسعار الذهب",
    label_en: "Gold prices",
    href: "/",
    subtitle_ar: "كل العيارات",
    subtitle_en: "All karats",
  },
  {
    id: "quick-currency",
    label_ar: "أسعار العملات",
    label_en: "Currency rates",
    href: "/currency",
    subtitle_ar: "الأسعار والتاريخ",
    subtitle_en: "Rates and history",
  },
  {
    id: "quick-manufacturers",
    label_ar: "المصنّعون",
    label_en: "Manufacturers",
    href: "/manufacturers",
    subtitle_ar: "مقارنة الرسوم",
    subtitle_en: "Fee comparison",
  },
  {
    id: "quick-news",
    label_ar: "الأخبار",
    label_en: "News",
    href: "/news",
    subtitle_ar: "آخر التحديثات",
    subtitle_en: "Latest updates",
  },
];

/**
 * Header search with a server-backed dropdown.
 *
 * - Debounced so typing does not fire one request per key.
 * - Aborts the previous request and ignores stale responses.
 * - Keyboard: ArrowUp/Down, Enter, Escape; closing on outside click.
 * - A dedicated `/search` page remains only as a no-JS/fallback destination.
 */
export function SiteSearch() {
  const { lang, t } = useLanguage();
  const isAr = lang === "ar";
  const router = useRouter();
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const requestIdRef = useRef(0);

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [groups, setGroups] = useState<SearchGroup[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [activeIndex, setActiveIndex] = useState(-1);

  const flatItems = useMemo(() => groups.flatMap((group) => group.items), [groups]);

  const close = useCallback(() => {
    setOpen(false);
    setActiveIndex(-1);
    setLoading(false);
  }, []);

  useEffect(() => {
    if (!open) return;
    const id = setTimeout(() => inputRef.current?.focus(), 30);
    return () => clearTimeout(id);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent | TouchEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) close();
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("touchstart", onPointerDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("touchstart", onPointerDown);
    };
  }, [open, close]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, close]);

  // Debounced, abortable request. The request id guard covers the small window
  // between an abort and the rejected promise resolving. State is reset from
  // the input handler rather than synchronously inside this effect.
  useEffect(() => {
    const term = query.trim();
    if (!open || term.length < 2) {
      abortRef.current?.abort();
      return;
    }

    const timer = setTimeout(async () => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      const requestId = ++requestIdRef.current;
      setLoading(true);
      setError("");
      try {
        const response = await fetch(`/api/search?q=${encodeURIComponent(term)}`, {
          signal: controller.signal,
          cache: "no-store",
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = (await response.json()) as { groups?: SearchGroup[] };
        if (requestId !== requestIdRef.current) return;
        setGroups(Array.isArray(data.groups) ? data.groups : []);
        setActiveIndex(-1);
      } catch (err) {
        if (controller.signal.aborted) return;
        if (requestId !== requestIdRef.current) return;
        setGroups([]);
        setError(isAr ? "تعذّر البحث الآن. حاول مرة أخرى." : "Search is unavailable right now. Try again.");
        console.error("[site-search]", err);
      } finally {
        if (requestId === requestIdRef.current) setLoading(false);
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [query, open, isAr]);

  useEffect(() => {
    return () => abortRef.current?.abort();
  }, []);

  const goTo = useCallback(
    (item: SearchItem) => {
      close();
      setQuery("");
      router.push(item.href);
    },
    [close, router]
  );

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (flatItems.length === 0) return;
      setActiveIndex((index) => (index + 1) % flatItems.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      if (flatItems.length === 0) return;
      setActiveIndex((index) => (index <= 0 ? flatItems.length - 1 : index - 1));
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (activeIndex >= 0 && flatItems[activeIndex]) {
        goTo(flatItems[activeIndex]);
      } else if (query.trim()) {
        close();
        router.push(`/search?q=${encodeURIComponent(query.trim())}`);
      }
    }
  };

  const label = (item: SearchItem) => (isAr ? item.label_ar || item.label_en : item.label_en || item.label_ar);
  const subtitle = (item: SearchItem) =>
    isAr ? item.subtitle_ar || item.subtitle_en : item.subtitle_en || item.subtitle_ar;

  let runningIndex = -1;

  return (
    <div ref={rootRef} className="relative">
      <Button
        variant="ghost"
        size="icon-sm"
        onClick={() => setOpen((value) => !value)}
        aria-label={t("a11y.search")}
        aria-expanded={open}
        aria-haspopup="dialog"
        className={cn("text-muted-foreground hover:text-gold", open && "text-gold")}
      >
        <Search className="size-4" />
      </Button>

      {open && (
        <div
          role="dialog"
          aria-label={isAr ? "بحث في الموقع" : "Site search"}
          className="fixed inset-x-3 top-16 z-[60] overflow-hidden rounded-xl border border-border/70 bg-card/98 shadow-2xl shadow-black/30 backdrop-blur-md sm:absolute sm:inset-x-auto sm:end-0 sm:top-full sm:mt-2 sm:w-[26rem]"
        >
          <div className="flex items-center gap-2 border-b border-border/60 px-3">
            <Search className="size-4 shrink-0 text-muted-foreground" />
            <input
              ref={inputRef}
              value={query}
              onChange={(event) => {
                const next = event.target.value;
                setQuery(next);
                setActiveIndex(-1);
                if (next.trim().length < 2) {
                  abortRef.current?.abort();
                  setGroups([]);
                  setError("");
                  setLoading(false);
                }
              }}
              onKeyDown={onKeyDown}
              placeholder={isAr ? "ذهب، عملة، مصنّع، خبر..." : "Gold, currency, manufacturer, news..."}
              className="h-11 min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground/70"
              role="combobox"
              aria-expanded={groups.length > 0}
              aria-controls="site-search-results"
              aria-autocomplete="list"
              aria-activedescendant={
                activeIndex >= 0 ? `site-search-item-${activeIndex}` : undefined
              }
            />
            {loading && <Loader2 className="size-4 shrink-0 animate-spin text-gold" />}
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label={isAr ? "مسح البحث" : "Clear search"}
                className="rounded p-1 text-muted-foreground hover:text-foreground"
              >
                <X className="size-3.5" />
              </button>
            )}
          </div>

          <div id="site-search-results" role="listbox" className="max-h-[65vh] overflow-y-auto p-2">
            {query.trim().length < 2 ? (
              <div>
                <p className="px-2 pb-1 pt-1.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground/70">
                  {isAr ? "روابط سريعة" : "Quick links"}
                </p>
                {QUICK_LINKS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    role="option"
                    aria-selected={false}
                    onClick={() => goTo(item)}
                    className="flex w-full items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-start hover:bg-muted"
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium text-foreground">{label(item)}</span>
                      <span className="block truncate text-[11px] text-muted-foreground">{subtitle(item)}</span>
                    </span>
                    <ArrowUpRight className="size-3.5 shrink-0 text-muted-foreground" />
                  </button>
                ))}
              </div>
            ) : loading && groups.length === 0 ? (
              <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
                <Loader2 className="size-4 animate-spin text-gold" />
                {isAr ? "جاري البحث..." : "Searching..."}
              </div>
            ) : error ? (
              <div className="flex flex-col items-center gap-2 px-3 py-10 text-center text-sm text-red-400">
                <AlertCircle className="size-5" />
                {error}
              </div>
            ) : flatItems.length === 0 ? (
              <div className="px-3 py-10 text-center text-sm text-muted-foreground">
                <p>{isAr ? "لا توجد نتائج." : "No results."}</p>
                <p className="mt-1 text-xs">
                  {isAr ? "جرّب عيارًا مثل 21K أو عملة مثل USD." : "Try a karat like 21K or a currency like USD."}
                </p>
              </div>
            ) : (
              groups.map((group) => (
                <div key={group.type} className="mb-1 last:mb-0">
                  <p className="px-2 pb-1 pt-1.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground/70">
                    {isAr ? group.label_ar : group.label_en}
                  </p>
                  {group.items.map((item) => {
                    runningIndex += 1;
                    const index = runningIndex;
                    return (
                      <button
                        key={item.id}
                        id={`site-search-item-${index}`}
                        type="button"
                        role="option"
                        aria-selected={activeIndex === index}
                        onMouseEnter={() => setActiveIndex(index)}
                        onClick={() => goTo(item)}
                        className={cn(
                          "flex w-full items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-start",
                          activeIndex === index ? "bg-gold/10" : "hover:bg-muted"
                        )}
                      >
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-medium text-foreground">
                            {label(item)}
                          </span>
                          {subtitle(item) && (
                            <span className="block truncate text-[11px] text-muted-foreground">
                              {subtitle(item)}
                            </span>
                          )}
                        </span>
                        {item.meta && (
                          <span className="shrink-0 font-mono text-[11px] text-gold" dir="ltr">
                            {item.meta}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              ))
            )}
          </div>

          <div className="flex items-center justify-between border-t border-border/60 px-3 py-1.5 text-[10px] text-muted-foreground/70">
            <span>{isAr ? "Enter للفتح · Esc للإغلاق" : "Enter to open · Esc to close"}</span>
            <span dir="ltr">egoldlive.com</span>
          </div>
        </div>
      )}
    </div>
  );
}
