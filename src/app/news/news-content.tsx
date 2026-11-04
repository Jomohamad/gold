"use client";

import { useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { Newspaper, Clock, ChevronLeft, ArrowRight, AlertTriangle, Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { NewsTabs } from "@/components/news/news-tabs";
import { useNews } from "@/hooks/use-gold";
import { useLanguage } from "@/contexts/language-context";
import { trackEvent } from "@/lib/analytics";
import type { GoldNews } from "@/types";

const ITEMS_PER_PAGE = 6;

type PublicArticle = GoldNews & { excerpt_ar?: string; excerpt_en?: string };

const containerVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: { staggerChildren: 0.1 },
  },
};

const itemVariants = {
  hidden: { opacity: 0, y: 30 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.5, ease: [0.25, 0.46, 0.45, 0.94] as const } },
};

export default function NewsContent() {
  const [visibleCount, setVisibleCount] = useState(ITEMS_PER_PAGE);
  const { data: articles, isLoading, isError, isFetching, refetch } = useNews();
  const { lang, t } = useLanguage();
  const locale = lang === "ar" ? "ar-EG" : "en-US";

  const visibleArticles = (articles as PublicArticle[] | undefined)?.slice(0, visibleCount) ?? [];
  const hasMore = (articles?.length ?? 0) > visibleCount;

  function loadMore() {
    setVisibleCount((prev) => Math.min(prev + ITEMS_PER_PAGE, articles?.length ?? ITEMS_PER_PAGE));
  }

  const titleOf = (article: { title_ar: string; title_en: string }) =>
    (lang === "ar" ? article.title_ar : article.title_en) ||
    (lang === "ar" ? article.title_en : article.title_ar);

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        className="space-y-8"
      >
        <div className="flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-full bg-secondary">
            <Newspaper className="size-5 text-[var(--apple-blue)]" />
          </div>
          <div>
            <h1 className="text-[28px] leading-[1.1] font-semibold tracking-[-0.02em] text-foreground">{t("news.title")}</h1>
            <p className="text-sm text-muted-foreground">
              {t("news.subtitle")}
            </p>
          </div>
        </div>

        <NewsTabs active="news" />

        {isLoading && (
          <div className="flex items-center justify-center py-20">
            <div className="size-6 animate-spin rounded-full border-2 border-border border-t-gold" />
          </div>
        )}

        {isError && !isLoading && (
          <Card className="border-red-500/25 bg-red-500/5">
            <CardContent className="flex flex-col items-center justify-center gap-3 py-14 text-center">
              <AlertTriangle className="size-8 text-red-400" />
              <div>
                <p className="font-medium text-red-400">
                  {lang === "ar" ? "تعذّر تحميل الأخبار" : "News could not be loaded"}
                </p>
                <p className="mt-1 text-sm text-muted-foreground">
                  {lang === "ar"
                    ? "قد تكون المشكلة مؤقتة في الاتصال. يمكنك إعادة المحاولة دون مغادرة الصفحة."
                    : "This may be a temporary connection problem. Retry without leaving the page."}
                </p>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => void refetch()}
                disabled={isFetching}
                className="gap-2"
              >
                {isFetching ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <RefreshCw className="size-4" />
                )}
                {lang === "ar" ? "إعادة المحاولة" : "Try again"}
              </Button>
            </CardContent>
          </Card>
        )}

        {!isLoading && !isError && articles && articles.length === 0 && (
          <div className="flex flex-col items-center justify-center py-16 text-center text-muted-foreground">
            <Newspaper className="mb-2 size-8 opacity-50" />
            <p className="text-sm">{t("news.empty")}</p>
          </div>
        )}

        {visibleArticles.length > 0 && (
          <motion.div
            variants={containerVariants}
            initial="hidden"
            animate="visible"
            className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3"
          >
            {visibleArticles.map((article) => (
              <motion.article
                key={article.id}
                variants={itemVariants}
                className="bg-card group flex flex-col overflow-hidden rounded-2xl border border-border transition-all hover:border-[var(--apple-blue)]/30 "
              >
                <Link
                  href={`/news/${article.id}`}
                  className="flex flex-1 flex-col"
                  onClick={() => {
                    // Opening an article from the list is the real read action
                    // the dashboard counts.
                    trackEvent({
                      name: "news_open",
                      path: "/news",
                      meta: { id: article.id, category: "news_list" },
                    });
                  }}
                >
                  {article.image_url ? (
                    <div className="relative aspect-[16/10] overflow-hidden">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={article.image_url}
                        alt={titleOf(article)}
                        className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-110"
                      />
                      <div className="absolute inset-0 bg-black/35" />
                      <div className="absolute bottom-3 end-3 flex items-center gap-1.5 rounded-full bg-black/50 px-2.5 py-1 text-xs text-white/80 backdrop-blur-sm">
                        <Clock className="size-3" />
                        {new Date(article.published_at).toLocaleDateString(locale, {
                          year: "numeric",
                          month: "long",
                          day: "numeric",
                        })}
                      </div>
                    </div>
                  ) : (
                    <div className="flex aspect-[16/10] items-center justify-center bg-muted/40">
                      <Newspaper className="size-10 text-muted-foreground/40" />
                    </div>
                  )}

                  <div className="flex flex-1 flex-col gap-3 p-5">
                    <h2 className="font-heading text-base font-semibold leading-relaxed text-foreground line-clamp-2">
                      {titleOf(article)}
                    </h2>
                    <p className="text-sm leading-relaxed text-muted-foreground line-clamp-3">
                      {lang === "ar"
                        ? article.summary_ar || article.summary_en
                        : article.summary_en || article.summary_ar}
                    </p>
                    <div className="flex items-center justify-between border-t border-border pt-2 mt-auto">
                      <span className="text-xs text-muted-foreground">
                        {new Date(article.published_at).toLocaleDateString(locale, {
                          year: "numeric",
                          month: "long",
                          day: "numeric",
                        })}
                      </span>
                      <span className="flex items-center gap-1 text-xs font-medium text-[var(--apple-blue)]">
                        {t("news.readMore")}
                        <ArrowRight className="size-3 rtl:rotate-180" />
                      </span>
                    </div>
                  </div>
                </Link>
              </motion.article>
            ))}
          </motion.div>
        )}

        {hasMore && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="flex justify-center"
          >
            <Button
              variant="outline"
              size="lg"
              onClick={loadMore}
              className="gap-2 border-[var(--apple-blue)]/30 text-[var(--apple-blue)] hover:bg-secondary hover:text-[var(--apple-blue)]"
            >
              <ChevronLeft className="size-4 rtl:rotate-180" />
              {t("news.loadMore")}
            </Button>
          </motion.div>
        )}
      </motion.div>
    </div>
  );
}