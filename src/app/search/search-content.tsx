"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { AlertCircle, ArrowUpRight, Clock, Loader2, Pin, Search, X } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/contexts/language-context";
import { useSavedItems } from "@/hooks/use-personalization";
import { pinQueryParam } from "@/lib/search-pins";
import { trackSearch } from "@/lib/analytics";
import { cn } from "@/lib/utils";

const STORAGE_KEY = "gold_recent_searches";
const MAX_RECENT = 5;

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

function readRecent(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((value): value is string => typeof value === "string").slice(0, MAX_RECENT) : [];
  } catch {
    return [];
  }
}

function saveRecent(term: string) {
  if (typeof window === "undefined") return;
  const next = [term, ...readRecent().filter((entry) => entry !== term)].slice(0, MAX_RECENT);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {}
}

/**
 * Dedicated search page retained as the no-JavaScript fallback and as a
 * shareable results URL. It calls the same `/api/search` endpoint as the header
 * dropdown, so both experiences return the same verified data.
 */
export default function SearchContent({ initialQuery = "" }: { initialQuery?: string }) {
  const { lang } = useLanguage();
  const isAr = lang === "ar";

  const [query, setQuery] = useState(initialQuery);
  const [groups, setGroups] = useState<SearchGroup[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [recent, setRecent] = useState<string[]>([]);
  const abortRef = useRef<AbortController | null>(null);
  const requestRef = useRef(0);
  const { pinned } = useSavedItems();
  const pins = useMemo(() => pinQueryParam(pinned), [pinned]);

  useEffect(() => {
    const id = setTimeout(() => setRecent(readRecent()), 0);
    return () => clearTimeout(id);
  }, []);

  const runSearch = useCallback(async (term: string) => {
    const trimmed = term.trim();
    if (trimmed.length < 2) {
      abortRef.current?.abort();
      setGroups([]);
      setLoading(false);
      setError("");
      return;
    }
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const requestId = ++requestRef.current;
    setLoading(true);
    setError("");
    try {
      const response = await fetch(
        `/api/search?q=${encodeURIComponent(trimmed)}${pins ? `&pins=${encodeURIComponent(pins)}` : ""}`,
        {
          signal: controller.signal,
          cache: "no-store",
        }
      );
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = (await response.json()) as { groups?: SearchGroup[] };
      if (requestId !== requestRef.current) return;
      setGroups(Array.isArray(data.groups) ? data.groups : []);
      saveRecent(trimmed);
      setRecent(readRecent());
      // trackSearch collapses the per-keystroke debounce fires into one event
      // per term per minute, so a single typed search is no longer counted once
      // per pause in typing.
      trackSearch(trimmed, "search_page", (data.groups ?? []).some((group) => group.items.length > 0), "/search");
    } catch (err) {
      if (controller.signal.aborted) return;
      if (requestId !== requestRef.current) return;
      setGroups([]);
      setError(isAr ? "تعذّر تحميل نتائج البحث." : "Could not load search results.");
      console.error("[search-page]", err);
    } finally {
      if (requestId === requestRef.current) setLoading(false);
    }
  }, [isAr, pins]);

  useEffect(() => {
    const timer = setTimeout(() => void runSearch(query), initialQuery ? 0 : 300);
    return () => clearTimeout(timer);
  }, [query, runSearch, initialQuery]);

  const total = groups.reduce((sum, group) => sum + group.items.length, 0);
  const label = (item: SearchItem) => (isAr ? item.label_ar || item.label_en : item.label_en || item.label_ar);
  const subtitle = (item: SearchItem) =>
    isAr ? item.subtitle_ar || item.subtitle_en : item.subtitle_en || item.subtitle_ar;

  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex items-center gap-3">
        <div className="flex size-10 items-center justify-center rounded-full bg-secondary">
          <Search className="size-5 text-[var(--apple-blue)]" />
        </div>
        <div>
          <h1 className="text-[28px] leading-[1.1] font-semibold tracking-[-0.02em] text-foreground">
            {isAr ? "البحث في الموقع" : "Search the site"}
          </h1>
          <p className="text-sm text-muted-foreground">
            {isAr
              ? "الذهب والعملات ومنتجات المصنّعين والأخبار والمقارنات."
              : "Gold, currencies, manufacturer products, news and comparisons."}
          </p>
        </div>
      </div>

      <div className="relative mt-6">
        <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={isAr ? "اكتب عيارًا أو عملة أو اسم مصنّع..." : "Type a karat, currency or manufacturer..."}
          className="h-11 ps-9 pe-10"
          autoFocus
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery("")}
            aria-label={isAr ? "مسح البحث" : "Clear search"}
            className="absolute end-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
          >
            <X className="size-4" />
          </button>
        )}
      </div>

      {recent.length > 0 && !query.trim() && (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
            <Clock className="size-3.5" />
            {isAr ? "بحث سابق:" : "Recent:"}
          </span>
          {recent.map((term) => (
            <button
              key={term}
              type="button"
              onClick={() => setQuery(term)}
              className="rounded-full border border-border px-2.5 py-1 text-xs text-muted-foreground hover:border-[var(--apple-blue)]/40 hover:text-[var(--apple-blue)]"
            >
              {term}
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              try {
                localStorage.removeItem(STORAGE_KEY);
              } catch {}
              setRecent([]);
            }}
            className="text-xs text-muted-foreground hover:text-red-400"
          >
            {isAr ? "مسح" : "Clear"}
          </button>
        </div>
      )}

      <div className="mt-6">
        {query.trim().length < 2 ? (
          <Card className="border-border bg-card">
            <CardContent className="flex flex-col items-center gap-2 py-16 text-center text-sm text-muted-foreground">
              <Search className="size-8 text-muted-foreground/40" />
              <p>{isAr ? "اكتب حرفين على الأقل لبدء البحث." : "Type at least two characters to search."}</p>
            </CardContent>
          </Card>
        ) : loading ? (
          <div className="flex items-center justify-center gap-2 py-16 text-sm text-muted-foreground">
            <Loader2 className="size-5 animate-spin text-[var(--apple-blue)]" />
            {isAr ? "جاري البحث..." : "Searching..."}
          </div>
        ) : error ? (
          <Card className="border-red-500/30 bg-red-500/5">
            <CardContent className="flex flex-col items-center gap-3 py-12 text-center text-sm text-red-400">
              <AlertCircle className="size-6" />
              {error}
              <Button variant="outline" size="sm" onClick={() => void runSearch(query)}>
                {isAr ? "إعادة المحاولة" : "Try again"}
              </Button>
            </CardContent>
          </Card>
        ) : total === 0 ? (
          <Card className="border-border bg-card">
            <CardContent className="flex flex-col items-center gap-2 py-16 text-center text-sm text-muted-foreground">
              <Search className="size-8 text-muted-foreground/40" />
              <p>{isAr ? "لا توجد نتائج مطابقة." : "No matching results."}</p>
              <p className="text-xs">
                {isAr ? "جرّب كلمة أقصر أو تحقق من الإملاء." : "Try a shorter term or check the spelling."}
              </p>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-6">
            <p className="text-sm text-muted-foreground">
              {total} {isAr ? "نتيجة لـ" : "results for"} «{query.trim()}»
            </p>
            {groups.map((group) => (
              <section key={group.type}>
                <h2 className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  {group.type === "pinned" && <Pin className="size-3 text-[var(--apple-blue)]" />}
                  {isAr ? group.label_ar : group.label_en}
                </h2>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {group.items.map((item) => (
                    <Link
                      key={item.id}
                      href={item.href}
                      className={cn(
                        "flex min-w-0 items-center justify-between gap-3 rounded-xl border border-border bg-card p-3 transition-colors",
                        "hover:border-[var(--apple-blue)]/40 hover:bg-card"
                      )}
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-foreground">{label(item)}</span>
                        {subtitle(item) && (
                          <span className="block truncate text-[11px] text-muted-foreground">{subtitle(item)}</span>
                        )}
                      </span>
                      <span className="flex shrink-0 items-center gap-2">
                        {item.meta && (
                          <span className="font-mono text-[11px] text-[var(--apple-blue)]" dir="ltr">
                            {item.meta}
                          </span>
                        )}
                        <ArrowUpRight className="size-3.5 text-muted-foreground" />
                      </span>
                    </Link>
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
