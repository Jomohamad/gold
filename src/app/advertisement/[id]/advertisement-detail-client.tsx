"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import { Megaphone, ArrowRight, ArrowLeft } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useLanguage } from "@/contexts/language-context";

interface AdDetail {
  id: number;
  title_ar: string;
  title_en: string;
  content_ar: string;
  content_en: string;
  image_url?: string | null;
}

export default function AdvertisementDetailClient({ ad }: { ad: AdDetail }) {
  const { lang, t } = useLanguage();

  const title =
    (lang === "ar" ? ad.title_ar : ad.title_en) ||
    (lang === "ar" ? ad.title_en : ad.title_ar) ||
    t("advertisements.detailTitle");
  const content =
    (lang === "ar" ? ad.content_ar : ad.content_en) ||
    (lang === "ar" ? ad.content_en : ad.content_ar) ||
    "";
  const BackIcon = lang === "ar" ? ArrowRight : ArrowLeft;

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6 lg:px-8">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        className="space-y-6"
      >
        <Link
          href="/"
          className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "gap-1.5")}
        >
          <BackIcon className="size-4" />
          {t("advertisements.back")}
        </Link>

        <div className="flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-full bg-secondary">
            <Megaphone className="size-5 text-[var(--apple-blue)]" />
          </div>
          <div>
            <h1 className="text-[28px] leading-[1.1] font-semibold tracking-[-0.02em] text-foreground">{title}</h1>
            <p className="text-sm text-muted-foreground">{t("advertisements.title")}</p>
          </div>
        </div>

        <Card className="bg-card overflow-hidden border-border">
          {ad.image_url ? (
            <div className="w-full bg-muted">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={ad.image_url}
                alt={title}
                className="mx-auto block h-auto max-w-full"
              />
            </div>
          ) : null}
          {content ? (
            <CardContent className="p-6">
              <p className="whitespace-pre-line leading-relaxed text-muted-foreground">
                {content}
              </p>
            </CardContent>
          ) : null}
        </Card>
      </motion.div>
    </div>
  );
}