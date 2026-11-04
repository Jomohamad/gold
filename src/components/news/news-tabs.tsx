"use client";

import Link from "next/link";
import { useLanguage } from "@/contexts/language-context";
import { cn } from "@/lib/utils";

export type NewsTabKey = "news" | "reports" | "analytics";

const TABS: { key: NewsTabKey; href: string; ar: string; en: string }[] = [
  { key: "news", href: "/news", ar: "الأخبار", en: "News" },
  { key: "reports", href: "/news/reports", ar: "تقارير الأسعار", en: "Price reports" },
  { key: "analytics", href: "/news/analytics", ar: "تحليلات الأسعار", en: "Analytics" },
];

/**
 * Real links rather than client-only tab state.
 *
 * Each section keeps its own crawlable URL, so analytics is part of News for
 * visitors without losing the old `/analytics` address (which redirects here).
 */
export function NewsTabs({ active }: { active: NewsTabKey }) {
  const { lang } = useLanguage();
  const isAr = lang === "ar";

  return (
    <nav
      aria-label={isAr ? "أقسام الأخبار" : "News sections"}
      className="inline-flex flex-wrap items-center gap-1 rounded-full bg-secondary p-1"
    >
      {TABS.map((tab) => {
        const isActive = tab.key === active;
        return (
          <Link
            key={tab.key}
            href={tab.href}
            aria-current={isActive ? "page" : undefined}
            className={cn(
              "rounded-full px-3.5 py-1.5 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
              isActive
                ? "bg-card text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            {isAr ? tab.ar : tab.en}
          </Link>
        );
      })}
    </nav>
  );
}
