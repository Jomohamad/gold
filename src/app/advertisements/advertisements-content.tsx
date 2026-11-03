"use client";

import { useMemo } from "react";
import { motion } from "framer-motion";
import Link from "next/link";
import { Megaphone } from "lucide-react";
import { useGoldPrices } from "@/hooks/use-gold";
import { useLanguage } from "@/contexts/language-context";
import { AdvertisementCard, sortAnnouncements } from "@/components/ads/AdvertisementCard";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export default function AdvertisementsContent() {
  const { data } = useGoldPrices();
  const { t } = useLanguage();

  const announcements = useMemo(
    () => sortAnnouncements(data?.announcements ?? []),
    [data?.announcements]
  );

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        className="space-y-8"
      >
        <div>
          <Link
            href="/"
            className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "mb-4 gap-1.5")}
          >
            {t("advertisements.back")}
          </Link>
          <div className="flex items-center gap-3">
            <div className="flex size-10 items-center justify-center rounded-full bg-secondary">
              <Megaphone className="size-5 text-[var(--apple-blue)]" />
            </div>
            <div>
              <h1 className="text-[28px] leading-[1.1] font-semibold tracking-[-0.02em] text-foreground">{t("advertisements.pageTitle")}</h1>
              <p className="text-sm text-muted-foreground">{t("advertisements.pageSubtitle")}</p>
            </div>
          </div>
        </div>

        {announcements.length > 0 ? (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-3"
          >
            {announcements.map((ann, i) => (
              <motion.div
                key={ann.id}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.05 }}
              >
                <AdvertisementCard ann={ann} />
              </motion.div>
            ))}
          </motion.div>
        ) : (
          <div className="flex flex-col items-center justify-center py-20 text-center text-muted-foreground">
            <Megaphone className="mb-3 size-10 opacity-50" />
            <p className="text-sm">{t("advertisements.empty")}</p>
          </div>
        )}
      </motion.div>
    </div>
  );
}