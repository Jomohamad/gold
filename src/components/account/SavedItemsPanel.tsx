"use client";

import Link from "next/link";
import { ArrowUpRight, Heart, Pin, PinOff, Star, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useLanguage } from "@/contexts/language-context";
import { useSavedItems } from "@/hooks/use-personalization";
import { cn } from "@/lib/utils";
import type { SavedItem, SavedItemType } from "@/lib/user-saved-items";

function labelFor(item: SavedItem, lang: string): string {
  return lang === "ar" ? item.label_ar || item.label_en || item.item_key : item.label_en || item.label_ar || item.item_key;
}

const TYPE_ICONS: Record<SavedItemType, typeof Star> = {
  karat: Star,
  coin: Star,
  currency: Star,
  manufacturer: Star,
  product: Star,
  news: Star,
  comparison: Star,
};

function SavedCard({
  item,
  lang,
  onPin,
  onRemove,
  onSave,
}: {
  item: SavedItem;
  lang: string;
  onPin: (item: SavedItem) => void;
  onRemove: (item: SavedItem) => void;
  onSave: (item: SavedItem) => void;
}) {
  const isAr = lang === "ar";
  const Icon = TYPE_ICONS[item.item_type] ?? Star;
  return (
    <div className="flex items-start gap-3 rounded-lg border border-border bg-background p-3">
      <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-secondary">
        <Icon className="size-4 text-[var(--apple-blue)]" />
      </div>
      <div className="min-w-0 flex-1">
        <Link
          href={item.href}
          className="flex items-center gap-1 text-sm font-medium text-foreground hover:text-[var(--apple-blue)]"
        >
          <span className="truncate">{labelFor(item, lang)}</span>
          <ArrowUpRight className="size-3.5 shrink-0" />
        </Link>
        <p className="mt-0.5 text-[11px] uppercase tracking-wide text-muted-foreground">{item.item_type}</p>
      </div>
      <div className="flex items-center gap-0.5">
        <Button
          variant="ghost"
          size="icon-xs"
          onClick={() => onPin(item)}
          aria-label={item.pinned ? (isAr ? "إلغاء التثبيت" : "Unpin") : (isAr ? "تثبيت" : "Pin")}
          title={item.pinned ? (isAr ? "إلغاء التثبيت" : "Unpin") : (isAr ? "تثبيت" : "Pin")}
        >
          {item.pinned ? <PinOff className="size-3.5" /> : <Pin className="size-3.5" />}
        </Button>
        {item.favorite ? (
          <Button
            variant="ghost"
            size="icon-xs"
            onClick={() => onRemove(item)}
            aria-label={isAr ? "إزالة من المفضلة" : "Remove from favourites"}
            title={isAr ? "إزالة من المفضلة" : "Remove from favourites"}
          >
            <X className="size-3.5" />
          </Button>
        ) : (
          <Button
            variant="ghost"
            size="icon-xs"
            onClick={() => onSave(item)}
            aria-label={isAr ? "إضافة للمفضلة" : "Add to favourites"}
            title={isAr ? "إضافة للمفضلة" : "Add to favourites"}
          >
            <Heart className="size-3.5" />
          </Button>
        )}
      </div>
    </div>
  );
}

/**
 * Pinned, favourite and recently-saved items for the signed-in member.
 * Guests keep the same list in localStorage until they sign in, when it is
 * merged into the account by `useSavedItems`.
 */
export function SavedItemsPanel() {
  const { lang } = useLanguage();
  const isAr = lang === "ar";
  const { pinned, favourites, items, setPinned, remove, add, isLoading } = useSavedItems();

  // A pinned favourite is shown once, in the pinned group, but keeps its
  // remove-from-favourites control there.
  const favouriteOnly = favourites.filter((item) => !item.pinned);

  const recent = [...items]
    .filter((item) => item.created_at)
    .sort((a, b) => (a.created_at < b.created_at ? 1 : -1))
    .slice(0, 4);

  const onPin = (item: SavedItem) => {
    void setPinned(item, !item.pinned);
  };
  const onRemove = (item: SavedItem) => {
    void remove(item.item_type, item.item_key);
  };
  const onSave = (item: SavedItem) => {
    void add(item);
  };

  return (
    <section id="saved" className="scroll-mt-24">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-[17px] leading-snug font-semibold tracking-[-0.02em] text-foreground">
          <Heart className="size-5 text-[var(--apple-blue)]" />
          {isAr ? "المفضلة والمثبتة" : "Favourites & pins"}
          <span className="text-xs font-normal text-muted-foreground">({items.length})</span>
        </h2>
        <Button variant="ghost" size="sm" className="gap-1.5" render={<Link href="/charts" />}>
          {isAr ? "تصفح المخططات" : "Browse charts"}
          <ArrowUpRight className="size-3.5" />
        </Button>
      </div>

      {isLoading ? (
        <Card className="mt-3 border-border bg-card">
          <CardContent className="flex justify-center p-6">
            <div className="size-5 animate-spin rounded-full border-2 border-border border-t-gold" />
          </CardContent>
        </Card>
      ) : items.length === 0 ? (
        <Card className="mt-3 border-border bg-card">
          <CardContent className="flex flex-col items-center gap-2 p-8 text-center text-sm text-muted-foreground">
            <Star className="size-6 text-[var(--apple-blue)]/50" />
            <p>{isAr ? "لم تحفظ أي عنصر بعد." : "You have not saved any items yet."}</p>
            <p className="text-xs">
              {isAr
                ? "استخدم زر الحفظ بجوار العيار أو العملة أو المصنّع ليظهر هنا."
                : "Use the save button next to a karat, currency or manufacturer to see it here."}
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="mt-3 space-y-5">
          {pinned.length > 0 && (
            <div>
              <h3 className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                <Pin className="size-3.5 text-[var(--apple-blue)]" />
                {isAr ? "مثبتة" : "Pinned"}
              </h3>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {pinned.map((item) => (
                  <SavedCard key={`${item.item_type}:${item.item_key}`} item={item} lang={lang} onPin={onPin} onRemove={onRemove} onSave={onSave} />
                ))}
              </div>
            </div>
          )}

          {favouriteOnly.length > 0 && (
            <div>
              <h3 className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                <Heart className="size-3.5 text-[var(--apple-blue)]" />
                {isAr ? "المفضلة" : "Favourites"}
              </h3>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {favouriteOnly.map((item) => (
                  <SavedCard key={`${item.item_type}:${item.item_key}`} item={item} lang={lang} onPin={onPin} onRemove={onRemove} onSave={onSave} />
                ))}
              </div>
            </div>
          )}

          {recent.length > 0 && (
            <div>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                {isAr ? "أُضيفت مؤخرًا" : "Recently saved"}
              </h3>
              <div className={cn("grid grid-cols-1 gap-2 sm:grid-cols-2")}>
                {recent.map((item) => (
                  <SavedCard key={`recent:${item.item_type}:${item.item_key}`} item={item} lang={lang} onPin={onPin} onRemove={onRemove} onSave={onSave} />
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
