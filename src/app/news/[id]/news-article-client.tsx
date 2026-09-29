"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import { Newspaper, Clock, ArrowRight, ArrowLeft, ExternalLink } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { useLanguage } from "@/contexts/language-context";
import { sanitizeUrl } from "@/lib/news-content";
import { cn } from "@/lib/utils";

interface NewsArticle {
  id: number;
  title_ar: string;
  title_en: string;
  summary_ar: string;
  summary_en: string;
  content_ar: string;
  content_en: string;
  image_url?: string | null;
  source_url?: string | null;
  published_at: string;
}

export default function NewsArticleClient({ article }: { article: NewsArticle }) {
  const { lang, t } = useLanguage();
  const locale = lang === "ar" ? "ar-EG" : "en-US";
  const BackIcon = lang === "ar" ? ArrowRight : ArrowLeft;

  const title =
    (lang === "ar" ? article.title_ar : article.title_en) ||
    (lang === "ar" ? article.title_en : article.title_ar);
  const summary =
    (lang === "ar" ? article.summary_ar : article.summary_en) ||
    (lang === "ar" ? article.summary_en : article.summary_ar);
  const content =
    (lang === "ar" ? article.content_ar : article.content_en) ||
    (lang === "ar" ? article.content_en : article.content_ar);

  const date = new Date(article.published_at).toLocaleDateString(locale, {
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  // Re-validate URLs at render time as well as on write. These values come from
  // the database, so anything written before the write-side sanitization (or by
  // any other writer) must not be trusted in an href/src.
  const safeSourceUrl = sanitizeUrl(article.source_url ?? "");
  const safeImageUrl = sanitizeUrl(article.image_url ?? "", true);

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6 lg:px-8">
      <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }} className="space-y-6">
        <Link
          href="/news"
          className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "gap-1.5")}
        >
          <BackIcon className={cn("size-4", lang === "ar" && "rotate-180")} />
          {t("news.back")}
        </Link>

        <div className="space-y-3">
          <h1 className="text-2xl font-bold leading-relaxed text-foreground sm:text-3xl">{title}</h1>
          <div className="flex items-center gap-3 text-sm text-muted-foreground">
            <span className="flex items-center gap-1.5">
              <Newspaper className="size-4 text-gold" />
              {t("news.title")}
            </span>
            <span className="flex items-center gap-1.5">
              <Clock className="size-3.5" />
              {date}
            </span>
          </div>
        </div>

        {safeImageUrl && (
          <div className="relative aspect-[16/9] w-full overflow-hidden rounded-xl border border-border/50">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={safeImageUrl} alt={title} className="h-full w-full object-cover" />
          </div>
        )}

        {summary && (
          <p className="text-base font-medium leading-relaxed text-foreground">{summary}</p>
        )}

        {content && (
          <Card className="glass overflow-hidden border-border/50">
            <CardContent className="p-6">
              <p className="whitespace-pre-line leading-relaxed text-muted-foreground">{content}</p>
            </CardContent>
          </Card>
        )}

        {safeSourceUrl && (
          <div className="flex justify-end">
            <a
              href={safeSourceUrl}
              target="_blank"
              rel="noopener noreferrer nofollow"
              className={cn(buttonVariants({ variant: "outline", size: "sm" }), "gap-1.5 border-gold/30 text-gold hover:bg-gold/10 hover:text-gold")}
            >
              <ExternalLink className="size-3.5" />
              {t("news.readSource")}
            </a>
          </div>
        )}
      </motion.div>
    </div>
  );
}