"use client";

import { useState, useMemo, useCallback, useEffect, useRef } from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import { Search, X, Clock, TrendingUp, TrendingDown } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useGoldPrices } from "@/hooks/use-gold";
import { PriceDisplay } from "@/components/price/PriceMovement";
import { useLanguage } from "@/contexts/language-context";
import { trackEvent } from "@/lib/analytics";
import type { GoldPrice, PriceHistory } from "@/types";
import { CURRENCIES } from "@/types";

const STORAGE_KEY = "gold_recent_searches";
const MAX_RECENT = 5;

function getRecentSearches(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveRecentSearch(term: string) {
  if (typeof window === "undefined") return;
  const recent = getRecentSearches().filter((s) => s !== term);
  recent.unshift(term);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(recent.slice(0, MAX_RECENT)));
}

function clearRecentSearches() {
  if (typeof window === "undefined") return;
  localStorage.removeItem(STORAGE_KEY);
}

export default function SearchContent() {
  const { data: pricesData } = useGoldPrices();
  const { lang, t } = useLanguage();
  const locale = lang === "ar" ? "ar-EG" : "en-US";
  // The default value is resolved inside the memo so the dependency stays a
  // stable reference instead of a new array on every render.
  const activePrices = useMemo(
    () =>
      (pricesData?.prices ?? [])
        .filter((p) => p.is_active === 1)
        .sort((a, b) => a.sort_order - b.sort_order),
    [pricesData]
  );

  const changes = useMemo(() => {
    const history: PriceHistory[] = pricesData?.priceHistory ?? [];
    const byKarat: Record<string, PriceHistory[]> = {};
    for (const rec of history) {
      (byKarat[rec.karat] ??= []).push(rec);
    }
    const map: Record<string, number> = {};
    for (const [karat, recs] of Object.entries(byKarat)) {
      if (recs.length < 2) continue;
      const sorted = [...recs].sort(
        (a, b) =>
          new Date(a.recorded_at).getTime() - new Date(b.recorded_at).getTime()
      );
      const last = sorted[sorted.length - 1];
      const prev = sorted[sorted.length - 2];
      if (prev.sell_price > 0) {
        map[karat] = ((last.sell_price - prev.sell_price) / prev.sell_price) * 100;
      }
    }
    return map;
  }, [pricesData?.priceHistory]);

  const [query, setQuery] = useState("");
  const [recentSearches, setRecentSearches] = useState<string[]>([]);
  const [hasMounted, setHasMounted] = useState(false);
  const [focused, setFocused] = useState(false);
  const blurTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const id = setTimeout(() => {
      setHasMounted(true);
      setRecentSearches(getRecentSearches());
    }, 0);
    return () => clearTimeout(id);
  }, []);

  useEffect(() => {
    return () => {
      if (blurTimerRef.current) clearTimeout(blurTimerRef.current);
    };
  }, []);

  const handleFocus = () => {
    if (blurTimerRef.current) clearTimeout(blurTimerRef.current);
    setFocused(true);
  };

  const handleBlur = () => {
    if (blurTimerRef.current) clearTimeout(blurTimerRef.current);
    blurTimerRef.current = setTimeout(() => setFocused(false), 150);
  };

  const results = useMemo(() => {
    if (!query.trim()) return [];
    const q = query.toLowerCase();
    return activePrices.filter(
      (p) =>
        p.name_ar.toLowerCase().includes(q) ||
        p.name_en.toLowerCase().includes(q) ||
        p.karat.toLowerCase().includes(q) ||
        p.buy_price.toString().includes(q) ||
        p.sell_price.toString().includes(q)
    );
  }, [query, activePrices]);

  const currencyResults = useMemo(() => {
    if (!query.trim()) return [];
    const q = query.toLowerCase();
    return CURRENCIES.filter(
      (c) =>
        c.name_ar.toLowerCase().includes(q) ||
        c.name_en.toLowerCase().includes(q) ||
        c.code.toLowerCase().includes(q) ||
        c.symbol.toLowerCase().includes(q)
    );
  }, [query]);

  // Read inside handleSearch so the recorded event reflects the results shown
  // for the term that was searched, without re-creating the callback on every
  // keystroke.
  const searchResultsCountRef = useRef(0);
  useEffect(() => {
    searchResultsCountRef.current = results.length + currencyResults.length;
  }, [results.length, currencyResults.length]);

  const handleSearch = useCallback(
    (term: string) => {
      const trimmed = term.trim();
      if (!trimmed) return;
      saveRecentSearch(trimmed);
      setRecentSearches(getRecentSearches());
      // Records the search the visitor actually ran, so the admin dashboard can
      // show which terms are used and which ones return nothing.
      trackEvent({
        name: "search_performed",
        path: "/search",
        meta: {
          query: trimmed,
          query_length: trimmed.length,
          has_results: searchResultsCountRef.current > 0,
          source: "site_search",
        },
      });
    },
    []
  );

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && query.trim()) {
      handleSearch(query);
    }
  };

  function selectRecent(term: string) {
    setQuery(term);
    handleSearch(term);
  }

  function removeRecent(term: string) {
    const updated = recentSearches.filter((s) => s !== term);
    setRecentSearches(updated);
    if (typeof window !== "undefined") {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
    }
  }

  function handleClearAll() {
    clearRecentSearches();
    setRecentSearches([]);
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-8">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        className="space-y-8"
      >
        <div className="flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-xl bg-gold/10">
            <Search className="size-5 text-gold" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-foreground">{t("search.title")}</h1>
            <p className="text-sm text-muted-foreground">
              {t("search.subtitle")}
            </p>
          </div>
        </div>

        <div className="relative">
          <Search className="absolute right-4 top-1/2 size-5 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder={t("search.placeholder")}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            onFocus={handleFocus}
            onBlur={handleBlur}
            aria-expanded={hasMounted && focused && recentSearches.length > 0}
            aria-haspopup="listbox"
            className="h-12 pr-12 pl-4 text-base"
          />
          {query && (
            <button
              onClick={() => setQuery("")}
              aria-label={t("a11y.clearSearch")}
              className="absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground transition-colors hover:text-foreground"
            >
              <X className="size-4" />
            </button>
          )}

          {hasMounted && focused && recentSearches.length > 0 && !query && (
            <div className="absolute inset-x-0 top-full z-20 mt-2 max-h-72 overflow-y-auto rounded-xl border border-border/60 bg-card/95 p-2 shadow-xl shadow-black/20 backdrop-blur-md">
              <div className="flex items-center justify-between px-2 py-1.5">
                <h3 className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
                  <Clock className="size-3.5" />
                  {t("search.recentTitle")}
                </h3>
                <button
                  onClick={handleClearAll}
                  className="text-xs text-muted-foreground transition-colors hover:text-red-500"
                >
                  {t("search.clearAll")}
                </button>
              </div>
              <ul role="listbox" aria-label={t("search.recentTitle")} className="flex flex-col gap-0.5">
                {recentSearches.map((term) => (
                  <li role="option" key={term} aria-selected="false">
                    <div className="flex items-center gap-2 rounded-lg px-2 py-2 transition-colors hover:bg-muted">
                      <Clock className="size-3.5 shrink-0 text-muted-foreground/60" />
                      <button
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => {
                          selectRecent(term);
                          setFocused(false);
                        }}
                        className="min-w-0 flex-1 truncate text-left text-sm text-foreground transition-colors hover:text-gold"
                      >
                        {term}
                      </button>
                      <button
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => removeRecent(term)}
                        aria-label={t("a11y.removeRecent")}
                        className="shrink-0 text-muted-foreground transition-colors hover:text-red-500"
                      >
                        <X className="size-3.5" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <AnimatePresence mode="wait">
          {query.trim() && results.length === 0 && currencyResults.length === 0 && (
            <motion.div
              key="empty"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              className="flex flex-col items-center justify-center py-16"
            >
              <div className="mb-4 flex size-16 items-center justify-center rounded-full bg-muted/50">
                <Search className="size-8 text-muted-foreground" />
              </div>
              <h3 className="mb-2 text-lg font-semibold text-foreground">
                {t("search.noResults")}
              </h3>
              <p className="text-sm text-muted-foreground">
                {t("search.noResultsDesc")}
              </p>
            </motion.div>
          )}

          {(results.length > 0 || currencyResults.length > 0) && (
            <motion.div
              key="results"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="space-y-3"
            >
              <p className="text-sm text-muted-foreground">
                {results.length + currencyResults.length} {t("search.resultsFor")} &quot;{query}&quot;
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                {results.map((item, i) => (
                  <ResultCard
                    key={item.id}
                    item={item}
                    index={i}
                    locale={locale}
                    t={t}
                    change={changes[item.karat]}
                  />
                ))}
                {currencyResults.map((c, i) => (
                  <CurrencyResultCard
                    key={c.code}
                    currency={c}
                    index={results.length + i}
                  />
                ))}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {!query.trim() && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="grid gap-3 sm:grid-cols-2"
          >
            {activePrices.slice(0, 8).map((item, i) => (
              <ResultCard
                key={item.id}
                item={item}
                index={i}
                locale={locale}
                t={t}
                change={changes[item.karat]}
              />
            ))}
          </motion.div>
        )}
      </motion.div>
    </div>
  );
}

function ResultCard({
  item,
  index,
  locale,
  t,
  change,
}: {
  item: GoldPrice;
  index: number;
  locale: string;
  t: (key: string) => string;
  change?: number;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: index * 0.05 }}
    >
      <Link href={`/item/${item.karat}`} className="block">
        <Card className="glass group overflow-hidden border-border/50 transition-all hover:border-gold/30 hover:shadow-lg hover:shadow-gold/5">
          <CardContent className="flex items-center justify-between gap-4">
            <div className="space-y-1">
              <h3 className="font-heading text-sm font-semibold text-foreground">
                {item.name_ar}
              </h3>
              <p className="text-xs text-muted-foreground">{item.name_en}</p>
              {typeof change === "number" && (
                <div className="flex items-center gap-1">
                  {change >= 0 ? (
                    <TrendingUp className="size-3 text-emerald-500" />
                  ) : (
                    <TrendingDown className="size-3 text-red-500" />
                  )}
                  <span
                    className={`text-xs font-medium ${
                      change >= 0 ? "text-emerald-500" : "text-red-500"
                    }`}
                  >
                    {change >= 0 ? "+" : ""}
                    {change.toFixed(1)}%
                  </span>
                </div>
              )}
            </div>
            <div className="text-left space-y-1">
              <div>
                <p className="text-[10px] text-muted-foreground">{t("search.sell")}</p>
                <p className="font-mono text-sm font-bold">
                  <PriceDisplay value={item.sell_price} locale={locale} baseClass="text-gold" />
                </p>
              </div>
              <div>
                <p className="text-[10px] text-muted-foreground">{t("search.buy")}</p>
                <p className="font-mono text-sm font-semibold text-foreground">
                  <PriceDisplay value={item.buy_price} locale={locale} baseClass="text-foreground" />
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      </Link>
    </motion.div>
  );
}

function CurrencyResultCard({
  currency,
  index,
}: {
  currency: (typeof CURRENCIES)[number];
  index: number;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: index * 0.05 }}
    >
      <Link href={`/currency/${currency.code}`}>
        <Card className="glass group overflow-hidden border-border/50 transition-all hover:border-gold/30 hover:shadow-lg hover:shadow-gold/5">
          <CardContent className="flex items-center justify-between gap-4">
            <div className="space-y-1">
              <h3 className="font-heading text-sm font-semibold text-foreground">
                {currency.name_ar}
              </h3>
              <p className="text-xs text-muted-foreground">{currency.name_en}</p>
            </div>
            <div className="text-left space-y-1">
              <p className="font-mono text-sm font-bold text-gold">{currency.code}</p>
              <p className="font-mono text-xs font-semibold text-foreground">
                {currency.symbol}
              </p>
            </div>
          </CardContent>
        </Card>
      </Link>
    </motion.div>
  );
}
