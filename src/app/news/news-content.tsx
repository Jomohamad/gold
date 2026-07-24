"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import { Newspaper, Clock, ExternalLink, ChevronLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/contexts/language-context";

interface NewsArticle {
  id: number;
  title_ar: string;
  title_en: string;
  summary_ar: string;
  summary_en: string;
  source: string;
  date: string;
  image: string;
  source_url: string;
}

const ARTICLES: NewsArticle[] = [
  {
    id: 1,
    title_ar: "ارتفاع أسعار الذهب عالمياً مع توقعات البنك المركزي",
    title_en: "Gold Prices Rise Globally with Central Bank Expectations",
    summary_ar:
      "شهد سوق الذهب ارتفاعاً ملحوظاً في الأسعار عالمياً مع توقعات خفض الفائدة من قبل البنوك المركزية الكبرى، مما يعزز الطلب على المعدن النفيس كـ safe haven.",
    summary_en:
      "The gold market witnessed a significant price increase globally with expectations of rate cuts by major central banks.",
    source: "بلومبرغ العربية",
    date: "2025-07-23",
    image: "https://images.unsplash.com/photo-1610375461246-83df859d849d?w=400&h=250&fit=crop",
    source_url: "https://www.google.com/search?q=" + encodeURIComponent("ارتفاع أسعار الذهب عالمياً توقعات البنك المركزي 2025"),
  },
  {
    id: 2,
    title_ar: "مصر تسجل ارتفاعاً في سعر عيار 21 خلال التعاملات الصباحية",
    title_en: "Egypt Records Rise in 21K Gold Price During Morning Trading",
    summary_ar:
      "سجل سعر عيار 21 في السوق المصري ارتفاعاً بقيمة 50 جنيهاً للجرام الواحد، ليصل إلى مستويات قياسية جديدة مدفوعاً بالطلب المحلي والإقليمي.",
    summary_en:
      "The 21K gold price in the Egyptian market rose by 50 EGP per gram, reaching new record levels.",
    source: "الأهرام",
    date: "2025-07-22",
    image: "https://images.unsplash.com/photo-1610375461246-83df859d849d?w=400&h=250&fit=crop",
    source_url: "https://www.google.com/search?q=" + encodeURIComponent("Egypt gold price 21 karat rise morning trading 2025"),
  },
  {
    id: 3,
    title_ar: "تحليل: هل يتجاوز الذهب 3000 دولار للأونصة؟",
    title_en: "Analysis: Will Gold Surpass $3,000 Per Ounce?",
    summary_ar:
      "يتنبأ محللون بارتفاع أسعار الذهب عالمياً إلى مستويات غير مسبوقة مدفوعة بالتوترات الجيوسياسية وضعف الدولار الأمريكي.",
    summary_en:
      "Analysts predict gold prices will rise to unprecedented levels driven by geopolitical tensions and weak US dollar.",
    source: "رويترز",
    date: "2025-07-21",
    image: "https://images.unsplash.com/photo-1610375461246-83df859d849d?w=400&h=250&fit=crop",
    source_url: "https://www.google.com/search?q=" + encodeURIComponent("gold price per ounce analysis 3000 dollars forecast"),
  },
  {
    id: 4,
    title_ar: "البنك المركزي المصري يزيد احتياطي الذهب",
    title_en: "Central Bank of Egypt Increases Gold Reserves",
    summary_ar:
      "أعلن البنك المركزي المصري عن زيادة احتياطاته من الذهب بنسبة 10% خلال الربع الأخير، في خطوة تعكس استراتيجية التنويع الاستثماري.",
    summary_en:
      "The Central Bank of Egypt announced a 10% increase in its gold reserves during the last quarter.",
    source: "الجزيرة",
    date: "2025-07-20",
    image: "https://images.unsplash.com/photo-1610375461246-83df859d849d?w=400&h=250&fit=crop",
    source_url: "https://www.google.com/search?q=" + encodeURIComponent("Central Bank Egypt gold reserves increase 2025"),
  },
  {
    id: 5,
    title_ar: "نصائح الخبراء: أفضل أوقات الشراء والبيع في سوق الذهب",
    title_en: "Expert Tips: Best Times to Buy and Sell in Gold Market",
    summary_ar:
      "يقدم خبراء الذهب نصائحهم بشأن أفضل أوقات الشراء والبيع، مع التركيز على أهمية متابعة المؤشرات الاقتصادية العالمية والمحلية.",
    summary_en:
      "Gold experts offer tips on the best times to buy and sell, focusing on the importance of tracking global and local economic indicators.",
    source: "CNBC عربية",
    date: "2025-07-19",
    image: "https://images.unsplash.com/photo-1610375461246-83df859d849d?w=400&h=250&fit=crop",
    source_url: "https://www.google.com/search?q=" + encodeURIComponent("gold market best time buy sell tips experts 2025"),
  },
  {
    id: 6,
    title_ar: "تأثير الحروب العالمية على أسعار المعادن النفيسة",
    title_en: "Impact of Global Conflicts on Precious Metal Prices",
    summary_ar:
      "تتواصل التأثيرات على أسعار المعادن النفيسة مع استمرار الصراعات الجيوسياسية حول العالم، مما يدفع المستثمرين نحو الملاذات الآمنة.",
    summary_en:
      "The impact on precious metal prices continues with ongoing geopolitical conflicts around the world.",
    source: "مدونة الذهب",
    date: "2025-07-18",
    image: "https://images.unsplash.com/photo-1610375461246-83df859d849d?w=400&h=250&fit=crop",
    source_url: "https://www.google.com/search?q=" + encodeURIComponent("global conflicts impact precious metals gold prices"),
  },
];

const ITEMS_PER_PAGE = 3;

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
  const { lang, t } = useLanguage();
  const locale = lang === "ar" ? "ar-EG" : "en-US";
  const visibleArticles = ARTICLES.slice(0, visibleCount);
  const hasMore = visibleCount < ARTICLES.length;

  function loadMore() {
    setVisibleCount((prev) => Math.min(prev + ITEMS_PER_PAGE, ARTICLES.length));
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        className="space-y-8"
      >
        <div className="flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-xl bg-gold/10">
            <Newspaper className="size-5 text-gold" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-foreground">{t("news.title")}</h1>
            <p className="text-sm text-muted-foreground">
              {t("news.subtitle")}
            </p>
          </div>
        </div>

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
              className="glass group overflow-hidden rounded-2xl border border-border/50 transition-all hover:border-gold/30 hover:shadow-lg hover:shadow-gold/5"
            >
              <div className="relative aspect-[16/10] overflow-hidden">
                <img
                  src={article.image}
                  alt={article.title_ar}
                  className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-110"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent" />
                <div className="absolute bottom-3 right-3 flex items-center gap-1.5 rounded-full bg-black/50 px-2.5 py-1 text-xs text-white/80 backdrop-blur-sm">
                  <Clock className="size-3" />
                  {new Date(article.date).toLocaleDateString(locale, {
                    year: "numeric",
                    month: "long",
                    day: "numeric",
                  })}
                </div>
              </div>

              <div className="space-y-3 p-5">
                <h2 className="font-heading text-base font-semibold leading-relaxed text-foreground line-clamp-2">
                  {lang === "ar" ? article.title_ar : article.title_en}
                </h2>
                <p className="text-sm leading-relaxed text-muted-foreground line-clamp-3">
                  {lang === "ar" ? article.summary_ar : article.summary_en}
                </p>
                <div className="flex items-center justify-between pt-2 border-t border-border/30">
                  <span className="text-xs font-medium text-gold">
                    {article.source}
                  </span>
                  <button
                    onClick={() => window.open(article.source_url, "_blank", "noopener,noreferrer")}
                    className="flex items-center gap-1 text-xs text-muted-foreground transition-colors hover:text-gold"
                  >
                    {t("news.readMore")}
                    <ExternalLink className="size-3" />
                  </button>
                </div>
              </div>
            </motion.article>
          ))}
        </motion.div>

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
              className="gap-2 border-gold/30 text-gold hover:bg-gold/10 hover:text-gold"
            >
              <ChevronLeft className="size-4" />
              {t("news.loadMore")}
            </Button>
          </motion.div>
        )}
      </motion.div>
    </div>
  );
}
