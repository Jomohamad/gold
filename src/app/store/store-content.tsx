"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import { Store, ArrowRight, ArrowLeft } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { useLanguage } from "@/contexts/language-context";
import { trackEvent } from "@/lib/analytics";
import type { StoreView } from "@/types";

function StoreLogoImage({ store }: { store: StoreView }) {
  const { lang } = useLanguage();
  const name = lang === "ar" ? store.name_ar || store.name_en : store.name_en || store.name_ar;
  return store.image_url ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={store.image_url}
      alt={name}
      loading="lazy"
      decoding="async"
      className="h-full w-full object-contain"
    />
  ) : (
    <div className="flex h-full w-full items-center justify-center bg-secondary">
      <Store className="size-8 text-[var(--apple-blue)]" />
    </div>
  );
}

export default function StoreContent({ stores }: { stores: StoreView[] }) {
  const { lang, t } = useLanguage();
  const ArrowIcon = lang === "ar" ? ArrowLeft : ArrowRight;

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className="flex flex-col gap-4"
      >
        <div className="flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-full bg-secondary">
            <Store className="size-5 text-[var(--apple-blue)]" />
          </div>
          <div>
            <h1 className="text-[28px] leading-[1.1] font-semibold tracking-[-0.02em] text-foreground">{t("store.pageTitle")}</h1>
            <p className="text-sm text-muted-foreground">{t("store.pageSubtitle")}</p>
          </div>
        </div>

        {stores.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-border bg-card py-20 text-center">
            <div className="mb-4 flex size-14 items-center justify-center rounded-full bg-secondary">
              <Store className="size-7 text-[var(--apple-blue)]" />
            </div>
            <p className="text-[17px] leading-snug font-semibold tracking-[-0.02em] text-foreground">{t("store.empty")}</p>
            <p className="mt-1 max-w-md text-sm text-muted-foreground">{t("store.emptyHint")}</p>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {stores.map((store, i) => {
              const name =
                lang === "ar" ? store.name_ar || store.name_en : store.name_en || store.name_ar;
              const description =
                lang === "ar"
                  ? store.description_ar || store.description_en
                  : store.description_en || store.description_ar;
              return (
                <motion.div
                  key={store.id}
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: i * 0.05 }}
                >
                  <Link
                    href={`/store/${store.id}`}
                    className="block h-full"
                    aria-label={name}
                    onClick={() => {
                      // Opening a store page is the real store visit counted in
                      // the dashboard.
                      trackEvent({
                        name: "store_open",
                        path: "/store",
                        meta: { id: store.id, category: "store_list" },
                      });
                    }}
                  >
                    <Card className="bg-card h-full overflow-hidden transition-colors hover:border-[var(--apple-blue)]/30">
                      <div className="relative aspect-[16/9] w-full overflow-hidden border-b border-border bg-muted">
                        <StoreLogoImage store={store} />
                      </div>
                      <CardContent className="flex flex-col gap-2 p-5">
                        <h2 className="text-[17px] leading-snug font-semibold tracking-[-0.02em] text-foreground">{name}</h2>
                        {description ? (
                          <p className="line-clamp-2 text-sm leading-relaxed text-muted-foreground">
                            {description}
                          </p>
                        ) : null}
                        <div className="mt-1 flex items-center justify-between pt-2">
                          <span className="text-xs text-muted-foreground">
                            {t("store.productCount").replace("{count}", String(store.products.length))}
                          </span>
                          <span className="flex items-center gap-1 text-sm font-semibold text-[var(--apple-blue)]">
                            {t("store.viewStore")}
                            <ArrowIcon className="size-4" />
                          </span>
                        </div>
                      </CardContent>
                    </Card>
                  </Link>
                </motion.div>
              );
            })}
          </div>
        )}
      </motion.div>
    </div>
  );
}