"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import {
  Newspaper,
  Clock,
  ArrowRight,
  ArrowLeft,
  ExternalLink,
  BarChart3,
  GitCompareArrows,
  Coins,
  Factory,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { useLanguage } from "@/contexts/language-context";
import {
  extractYouTubeId,
  parseRichContent,
  sanitizeUrl,
  type NewsBlock,
} from "@/lib/news-content";
import { parseTimestamp, type DailyReportData } from "@/lib/daily-report-core";
import { ReportChartSection } from "@/components/news/report-chart-section";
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

const NEXT_LINKS = [
  { href: "/charts", ar: "المخططات", en: "Charts", icon: BarChart3 },
  { href: "/compare", ar: "المقارنة", en: "Compare", icon: GitCompareArrows },
  { href: "/currency", ar: "أسعار العملات", en: "Currency rates", icon: Coins },
  { href: "/manufacturers", ar: "المصنعين", en: "Manufacturers", icon: Factory },
] as const;

function RichContent({ blocks, lang }: { blocks: NewsBlock[]; lang: "ar" | "en" }) {
  return (
    <div className="space-y-4">
      {blocks.map((block, index) => {
        if (block.type === "heading") {
          return (
            <h2
              key={`heading-${index}`}
              className="pt-2 text-[17px] leading-snug font-semibold tracking-[-0.02em] leading-relaxed text-foreground sm:text-xl"
            >
              {block.text}
            </h2>
          );
        }

        if (block.type === "image") {
          return (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={`image-${index}`}
              src={block.url}
              alt={block.alt}
              loading="lazy"
              className="my-4 w-full rounded-xl border border-border object-cover"
            />
          );
        }

        if (block.type === "audio") {
          return (
            <audio key={`audio-${index}`} controls preload="metadata" className="my-4 w-full">
              <source src={block.url} />
            </audio>
          );
        }

        if (block.type === "video") {
          const youtubeId = extractYouTubeId(block.url);
          if (youtubeId) {
            return (
              <div
                key={`video-${index}`}
                className="my-4 aspect-video w-full overflow-hidden rounded-xl border border-border"
              >
                <iframe
                  src={`https://www.youtube-nocookie.com/embed/${youtubeId}`}
                  title={lang === "ar" ? "فيديو المقال" : "Article video"}
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                  className="h-full w-full"
                />
              </div>
            );
          }
          return (
            <video
              key={`video-${index}`}
              controls
              preload="metadata"
              className="my-4 w-full rounded-xl border border-border"
            >
              <source src={block.url} />
            </video>
          );
        }

        return (
          <p key={`paragraph-${index}`} className="leading-relaxed text-muted-foreground">
            {block.segments.map((segment, segmentIndex) => {
              const content = segment.bold ? (
                <strong className="font-semibold text-foreground">{segment.text}</strong>
              ) : segment.italic ? (
                <em>{segment.text}</em>
              ) : (
                segment.text
              );

              if (!segment.url) {
                return <span key={segmentIndex}>{content}</span>;
              }

              if (segment.url.startsWith("/") && !segment.url.startsWith("//")) {
                return (
                  <Link
                    key={segmentIndex}
                    href={segment.url}
                    className="font-medium text-[var(--apple-blue)] underline decoration-gold/40 underline-offset-4 hover:decoration-gold"
                  >
                    {content}
                  </Link>
                );
              }

              return (
                <a
                  key={segmentIndex}
                  href={segment.url}
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                  className="font-medium text-[var(--apple-blue)] underline decoration-gold/40 underline-offset-4 hover:decoration-gold"
                >
                  {content}
                </a>
              );
            })}
          </p>
        );
      })}
    </div>
  );
}

export default function NewsArticleClient({
  article,
  report,
}: {
  article: NewsArticle;
  report?: DailyReportData | null;
}) {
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

  const publishedTime = parseTimestamp(article.published_at);
  const publishedDate = publishedTime ? new Date(publishedTime) : null;
  const date = publishedDate
    ? publishedDate.toLocaleDateString(locale, {
        year: "numeric",
        month: "long",
        day: "numeric",
      })
    : article.published_at;

  // Re-validate URLs at render time as well as on write. These values come from
  // the database, so anything written before the write-side sanitization (or by
  // any other writer) must not be trusted in an href/src.
  const safeSourceUrl = sanitizeUrl(article.source_url ?? "");
  const safeImageUrl = sanitizeUrl(article.image_url ?? "", true);
  const blocks = parseRichContent(content);

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6 lg:px-8">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        className="space-y-6"
      >
        <Link
          href="/news"
          className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "gap-1.5")}
        >
          <BackIcon className={cn("size-4", lang === "ar" && "rotate-180")} />
          {t("news.back")}
        </Link>

        <div className="space-y-3">
          <h1 className="text-[28px] leading-[1.1] font-semibold tracking-[-0.02em] leading-relaxed text-foreground sm:text-3xl">{title}</h1>
          <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
            <span className="flex items-center gap-1.5">
              <Newspaper className="size-4 text-[var(--apple-blue)]" />
              {t("news.title")}
            </span>
            <span className="flex items-center gap-1.5">
              <Clock className="size-3.5" />
              <time dateTime={publishedDate?.toISOString()}>{date}</time>
            </span>
          </div>
        </div>

        {safeImageUrl && (
          <div className="relative aspect-[16/9] w-full overflow-hidden rounded-xl border border-border">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={safeImageUrl} alt={title} className="h-full w-full object-cover" />
          </div>
        )}

        {summary && (
          <p className="text-base font-medium leading-relaxed text-foreground">{summary}</p>
        )}

        {blocks.length > 0 && (
          <Card className="bg-card overflow-hidden border-border">
            <CardContent className="p-6">
              <RichContent blocks={blocks} lang={lang} />
            </CardContent>
          </Card>
        )}

        {report && <ReportChartSection report={report} />}

        {safeSourceUrl && (
          <div className="flex justify-end">
            <a
              href={safeSourceUrl}
              target="_blank"
              rel="noopener noreferrer nofollow"
              className={cn(
                buttonVariants({ variant: "outline", size: "sm" }),
                "gap-1.5 border-[var(--apple-blue)]/30 text-[var(--apple-blue)] hover:bg-secondary hover:text-[var(--apple-blue)]"
              )}
            >
              <ExternalLink className="size-3.5" />
              {t("news.readSource")}
            </a>
          </div>
        )}

        <section aria-label={lang === "ar" ? "روابط ذات صلة" : "Related links"}>
          <h2 className="mb-3 text-sm font-semibold text-muted-foreground">
            {lang === "ar" ? "تابع السوق" : "Follow the market"}
          </h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {NEXT_LINKS.map((link) => {
              const Icon = link.icon;
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  className="bg-card flex items-center gap-2 rounded-xl border border-border px-3 py-3 text-sm font-medium text-foreground transition-colors hover:border-[var(--apple-blue)]/30 hover:text-[var(--apple-blue)]"
                >
                  <Icon className="size-4 text-[var(--apple-blue)]" />
                  {lang === "ar" ? link.ar : link.en}
                </Link>
              );
            })}
          </div>
        </section>
      </motion.div>
    </div>
  );
}
