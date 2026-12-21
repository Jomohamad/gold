"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { AlertCircle, ArrowUpRight, Heart, Loader2, Pin, Search, X } from "lucide-react";
import { useLanguage } from "@/contexts/language-context";
import { Button } from "@/components/ui/button";
import { useSavedItems } from "@/hooks/use-personalization";
import { useGoldPrices } from "@/hooks/use-gold";
import { trackSearch } from "@/lib/analytics";
import { pageEnabled } from "@/lib/pages";
import { pinQueryParam } from "@/lib/search-pins";
import { navigateToPublicHref } from "@/lib/url-obfuscation-client";
import { cn } from "@/lib/utils";

interface SearchItem {
  id: string;
  label_ar: string;
  label_en: string;
  subtitle_ar?: string;
  subtitle_en?: string;
  href: string;
  meta?: string;
  pinned?: boolean;
}

interface SearchGroup {
  type: string;
  label_ar: string;
  label_en: string;
  items: SearchItem[];
}

const QUICK_LINKS: Array<SearchItem & { slug?: string }> = [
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
    slug: "currency",
    label_ar: "أسعار العملات",
    label_en: "Currency rates",
    href: "/currency",
    subtitle_ar: "الأسعار والتاريخ",
    subtitle_en: "Rates and history",
  },
  {
    id: "quick-manufacturers",
    slug: "manufacturers",
    label_ar: "المصنّعون",
    label_en: "Manufacturers",
    href: "/manufacturers",
    subtitle_ar: "مقارنة الرسوم",
    subtitle_en: "Fee comparison",
  },
  {
    id: "quick-news",
    slug: "news",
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
  const panelRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const requestIdRef = useRef(0);
  const { pinned, favourites } = useSavedItems();

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [groups, setGroups] = useState<SearchGroup[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [activeIndex, setActiveIndex] = useState(-1);
  const [category, setCategory] = useState("all");
  const [placeholderIndex, setPlaceholderIndex] = useState(0);

  const placeholders = isAr
    ? ["ابحث عن عيار 21 أو 24", "ابحث عن عملة مثل الدولار", "ابحث عن مصنّع أو منتج", "ابحث في الأخبار والتقارير"]
    : ["Search 21K or 24K gold", "Search a currency such as USD", "Search a manufacturer or product", "Search news and daily reports"];

  const pins = useMemo(() => pinQueryParam(pinned), [pinned]);

  // Quick links must never point at a page the owner has hidden.
  const { data: priceData } = useGoldPrices();
  const quickLinks = useMemo(
    () => QUICK_LINKS.filter((item) => !item.slug || pageEnabled(priceData?.settings, item.slug)),
    [priceData?.settings]
  );

  const savedShortcuts = useMemo<SearchItem[]>(() => {
    const seen = new Set<string>();
    return [...pinned, ...favourites]
      .filter((item) => {
        const key = `${item.item_type}:${item.item_key}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .slice(0, 8)
      .map((item) => ({
        id: `saved-${item.item_type}-${item.item_key}`,
        label_ar: item.label_ar || item.label_en || item.item_key,
        label_en: item.label_en || item.label_ar || item.item_key,
        subtitle_ar: item.pinned ? "مثبّت" : "مفضّلة",
        subtitle_en: item.pinned ? "Pinned" : "Favourite",
        href: item.href,
        pinned: item.pinned,
      }));
  }, [pinned, favourites]);

  const visibleGroups = useMemo(
    () => (category === "all" ? groups : groups.filter((group) => group.type === category)),
    [groups, category]
  );

  const flatItems = useMemo(
    () => visibleGroups.flatMap((group) => group.items),
    [visibleGroups]
  );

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
      const target = event.target as Node;
      if (rootRef.current?.contains(target) || panelRef.current?.contains(target)) return;
      close();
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

  // Lock the page behind the overlay so the results list is the only scroller.
  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [open]);

  // Cmd/Ctrl+K (and "/" outside a field) opens search from anywhere.
  useEffect(() => {
    const onGlobalKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.tagName === "SELECT" ||
        target?.isContentEditable;
      if ((event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey)) || (event.key === "/" && !typing)) {
        event.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener("keydown", onGlobalKey);
    return () => window.removeEventListener("keydown", onGlobalKey);
  }, []);

  // Rotating hint text only while the field is empty.
  useEffect(() => {
    if (!open || query.trim()) return;
    const id = setInterval(
      () => setPlaceholderIndex((index) => (index + 1) % placeholders.length),
      3200
    );
    return () => clearInterval(id);
  }, [open, query, placeholders.length]);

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
        const response = await fetch(
          `/api/search?q=${encodeURIComponent(term)}${pins ? `&pins=${encodeURIComponent(pins)}` : ""}`,
          {
            signal: controller.signal,
            cache: "no-store",
          }
        );
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = (await response.json()) as { groups?: SearchGroup[] };
        if (requestId !== requestIdRef.current) return;
        setGroups(Array.isArray(data.groups) ? data.groups : []);
        setCategory("all");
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
  }, [query, open, isAr, pins]);

  useEffect(() => {
    return () => abortRef.current?.abort();
  }, []);

  const goTo = useCallback(
    (item: SearchItem) => {
      // A committed search (the visitor acted on a result) is a real search
      // event; empty terms (quick links) are skipped by trackSearch itself.
      trackSearch(query, "header_search", flatItems.length > 0, "/search");
      close();
      setQuery("");
      void navigateToPublicHref(router, item.href);
    },
    [close, router, query, flatItems.length]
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
        // The /search page records the same term as well; trackSearch's
        // per-term window keeps this to a single event.
        trackSearch(query, "header_search", flatItems.length > 0, "/search");
        close();
        void navigateToPublicHref(
          router,
          `/search?q=${encodeURIComponent(query.trim())}`
        );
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
        className={cn("text-muted-foreground hover:text-[var(--apple-blue)]", open && "text-[var(--apple-blue)]")}
      >
        <Search className="size-4" />
      </Button>

      <AnimatePresence>
        {open && (
          <>
            <motion.div
              key="site-search-backdrop"
              aria-hidden
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              onClick={close}
              className="fixed inset-0 z-[70] bg-black/30 backdrop-blur-sm"
            />

            <motion.div
              key="site-search-panel"
              ref={panelRef}
              role="dialog"
              aria-modal="true"
              aria-label={isAr ? "بحث في الموقع" : "Site search"}
              initial={{ y: -28, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: -28, opacity: 0 }}
              transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
              className="fixed inset-x-0 top-0 z-[71]"
            >
              <div className="border-b border-border bg-popover">
                <div className="mx-auto w-full max-w-7xl px-3 pb-3 pt-3 sm:px-6 lg:px-8">
                  <div className="flex items-center gap-2 rounded-2xl border border-border bg-background px-3 focus-within:border-[var(--apple-blue)] focus-within:ring-2 focus-within:ring-border">
                    <Search className="size-4 shrink-0 text-muted-foreground" />
                    <input
                      ref={inputRef}
                      value={query}
                      onChange={(event) => {
                        const next = event.target.value;
                        setQuery(next);
                        setActiveIndex(-1);
                        setCategory("all");
                        if (next.trim().length < 2) {
                          abortRef.current?.abort();
                          setGroups([]);
                          setError("");
                          setLoading(false);
                        }
                      }}
                      onKeyDown={onKeyDown}
                      placeholder={placeholders[placeholderIndex]}
                      className="h-12 min-w-0 flex-1 bg-transparent text-base text-foreground outline-none placeholder:text-muted-foreground/70"
                      role="combobox"
                      aria-expanded={groups.length > 0}
                      aria-controls="site-search-results"
                      aria-autocomplete="list"
                      aria-activedescendant={
                        activeIndex >= 0 ? `site-search-item-${activeIndex}` : undefined
                      }
                    />
                    {loading && <Loader2 className="size-4 shrink-0 animate-spin text-[var(--apple-blue)]" />}
                    {query && (
                      <button
                        type="button"
                        onClick={() => setQuery("")}
                        aria-label={isAr ? "مسح البحث" : "Clear search"}
                        className="rounded p-1.5 text-muted-foreground hover:text-foreground"
                      >
                        <X className="size-4" />
                      </button>
                    )}
                    <kbd className="hidden shrink-0 rounded border border-border px-1.5 py-0.5 text-[10px] text-muted-foreground sm:inline">
                      Esc
                    </kbd>
                    <button
                      type="button"
                      onClick={close}
                      aria-label={isAr ? "إغلاق البحث" : "Close search"}
                      className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                    >
                      <X className="size-4" />
                    </button>
                  </div>

          {groups.length > 1 && (
            <div className="flex gap-1.5 overflow-x-auto border-b border-border px-2 py-2">
              {[
                { type: "all", ar: "الكل", en: "All" },
                ...groups.map((group) => ({
                  type: group.type,
                  ar: group.label_ar,
                  en: group.label_en,
                })),
              ].map((entry) => (
                <button
                  key={entry.type}
                  type="button"
                  aria-pressed={category === entry.type}
                  onClick={() => {
                    setCategory(entry.type);
                    setActiveIndex(-1);
                  }}
                  className={cn(
                    "shrink-0 rounded-full px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
                    category === entry.type
                      ? "bg-[var(--apple-pricing-blue)] text-white"
                      : "bg-muted/60 text-muted-foreground hover:text-foreground"
                  )}
                >
                  {isAr ? entry.ar : entry.en}
                </button>
              ))}
            </div>
          )}

          <div id="site-search-results" role="listbox" className="max-h-[65vh] overflow-y-auto p-2">
            {query.trim().length < 2 ? (
              <div>
                {savedShortcuts.length > 0 && (
                  <>
                    <p className="px-2 pb-1 pt-1.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground/70">
                      {isAr ? "المثبّتة والمفضّلة" : "Pinned & favourites"}
                    </p>
                    {savedShortcuts.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        role="option"
                        aria-selected={false}
                        onClick={() => goTo(item)}
                        className="flex w-full items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-start hover:bg-muted"
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          {item.pinned ? (
                            <Pin className="size-3.5 shrink-0 text-[var(--apple-blue)]" />
                          ) : (
                            <Heart className="size-3.5 shrink-0 text-muted-foreground" />
                          )}
                          <span className="min-w-0">
                            <span className="block truncate text-sm font-medium text-foreground">
                              {label(item)}
                            </span>
                            <span className="block truncate text-[11px] text-muted-foreground">
                              {subtitle(item)}
                            </span>
                          </span>
                        </span>
                        <ArrowUpRight className="size-3.5 shrink-0 text-muted-foreground" />
                      </button>
                    ))}
                  </>
                )}
                {quickLinks.length > 0 && (
                  <>
                <p className="px-2 pb-1 pt-3 text-[11px] font-medium uppercase tracking-wide text-muted-foreground/70">
                  {isAr ? "روابط سريعة" : "Quick links"}
                </p>
                {quickLinks.map((item) => (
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
                  </>
                )}
              </div>
            ) : loading && groups.length === 0 ? (
              <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
                <Loader2 className="size-4 animate-spin text-[var(--apple-blue)]" />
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
              visibleGroups.map((group) => (
                <div key={group.type} className="mb-1 last:mb-0">
                  <p className="flex items-center gap-1.5 px-2 pb-1 pt-1.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground/70">
                    {group.type === "pinned" && <Pin className="size-3 text-[var(--apple-blue)]" />}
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
                          activeIndex === index ? "bg-secondary" : "hover:bg-muted"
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
                          <span className="shrink-0 font-mono text-[11px] text-[var(--apple-blue)]" dir="ltr">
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

                  <div className="flex items-center justify-between border-t border-border px-3 py-1.5 text-[10px] text-muted-foreground/70">
                    <span>{isAr ? "Enter للفتح · Esc للإغلاق" : "Enter to open · Esc to close"}</span>
                    <span dir="ltr">egoldlive.com</span>
                  </div>
                </div>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}
