"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import { Store, ArrowRight, ArrowLeft, Package, Coins } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { useLanguage } from "@/contexts/language-context";
import type { StoreView, StoreProductView } from "@/types";

function formatPrice(value: number, locale: string): string {
  return value.toLocaleString(locale, { maximumFractionDigits: 2 });
}

function ProductCard({ product }: { product: StoreProductView }) {
  const { lang, t } = useLanguage();
  const locale = lang === "ar" ? "ar-EG" : "en-US";
  const name = lang === "ar" ? product.name_ar || product.name_en : product.name_en || product.name_ar;
  const description =
    lang === "ar"
      ? product.description_ar || product.description_en
      : product.description_en || product.description_ar;
  const category =
    lang === "ar" ? product.category_ar || product.category_en : product.category_en || product.category_ar;

  return (
    <Card className="bg-card h-full overflow-hidden transition-colors hover:border-[var(--apple-blue)]/30">
      <div className="relative aspect-square w-full overflow-hidden border-b border-border bg-muted">
        {product.image_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={product.image_url}
            alt={name}
            loading="lazy"
            decoding="async"
            className="h-full w-full object-contain p-4"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-secondary">
            <Package className="size-10 text-[var(--apple-blue)]" />
          </div>
        )}
      </div>
      <CardContent className="flex flex-col gap-2 p-5">
        {category ? (
          <span className="w-fit rounded bg-secondary px-2 py-0.5 text-[11px] font-medium text-[var(--apple-blue)]">
            {category}
          </span>
        ) : null}
        <h3 className="text-base font-semibold text-foreground">{name}</h3>
        {description ? (
          <p className="line-clamp-2 text-sm leading-relaxed text-muted-foreground">{description}</p>
        ) : null}
        <div className="mt-2 border-t border-border pt-3">
          {product.display_price !== null ? (
            <p className="font-mono text-[17px] leading-snug font-semibold tracking-[-0.02em] text-[var(--apple-blue)]">
              {formatPrice(product.display_price, locale)}
              <span className="ms-1 text-xs font-normal text-muted-foreground">{t("common.currency")}</span>
            </p>
          ) : (
            <p className="text-sm text-muted-foreground">{t("store.priceUnavailable")}</p>
          )}
          {product.price_type === "gold" && (
            <p className="mt-1 flex items-center gap-1 text-[11px] text-muted-foreground">
              <Coins className="size-3 shrink-0" />
              {t("store.goldBasedPrice")}
              {product.gold_basis_ar || product.gold_basis_en
                ? ` (${lang === "ar" ? product.gold_basis_ar : product.gold_basis_en} · ${
                    product.gold_amount
                  } ${lang === "ar" ? product.gold_unit_ar : product.gold_unit_en})`
                : ""}
            </p>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

export default function StoreDetailContent({ store }: { store: StoreView }) {
  const { lang, t } = useLanguage();
  const ArrowIcon = lang === "ar" ? ArrowRight : ArrowLeft;
  const name = lang === "ar" ? store.name_ar || store.name_en : store.name_en || store.name_ar;
  const description =
    lang === "ar"
      ? store.description_ar || store.description_en
      : store.description_en || store.description_ar;

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className="flex flex-col gap-6"
      >
        <Link
          href="/store"
          className="flex w-fit items-center gap-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-[var(--apple-blue)]"
        >
          <ArrowIcon className="size-4" />
          {t("store.backToStores")}
        </Link>

        <div className="bg-card flex flex-col items-center gap-4 rounded-2xl border border-border p-6 text-center sm:flex-row sm:text-start">
          <div className="flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-border bg-muted sm:size-24">
            {store.image_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={store.image_url}
                alt={name}
                loading="lazy"
                decoding="async"
                className="h-full w-full object-contain p-1"
              />
            ) : (
              <Store className="size-10 text-[var(--apple-blue)]" />
            )}
          </div>
          <div>
            <h1 className="text-[28px] leading-[1.1] font-semibold tracking-[-0.02em] text-foreground">{name}</h1>
            {description ? (
              <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted-foreground">{description}</p>
            ) : null}
          </div>
        </div>

        {store.products.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-border bg-card py-20 text-center">
            <Package className="mb-3 size-10 text-muted-foreground/40" />
            <p className="text-sm font-medium text-muted-foreground">{t("store.noProducts")}</p>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {store.products.map((product, i) => (
              <motion.div
                key={product.id}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.05 }}
              >
                <ProductCard product={product} />
              </motion.div>
            ))}
          </div>
        )}
      </motion.div>
    </div>
  );
}