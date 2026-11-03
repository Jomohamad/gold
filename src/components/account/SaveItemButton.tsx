"use client";

import { Heart, Pin } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/contexts/language-context";
import { useSavedItems } from "@/hooks/use-personalization";
import { cn } from "@/lib/utils";
import type { SavedItemInput } from "@/lib/user-saved-items";

/**
 * One-click favourite for a stable item (karat, currency, manufacturer...).
 * The item key must be the identifier used by the destination page, never a
 * translated label, so switching language cannot create a duplicate.
 */
export function SaveItemButton({
  item,
  showPin = true,
  className,
}: {
  item: SavedItemInput;
  showPin?: boolean;
  className?: string;
}) {
  const { lang } = useLanguage();
  const isAr = lang === "ar";
  const { isSaved, toggle, setPinned, items } = useSavedItems();
  const saved = isSaved(item.item_type, item.item_key);
  const savedItem = items.find(
    (entry) => entry.item_type === item.item_type && entry.item_key === item.item_key
  );

  return (
    <div className={cn("flex items-center gap-1", className)}>
      <Button
        variant={saved ? "secondary" : "outline"}
        size="sm"
        className={cn("gap-1.5", saved && "border-[var(--apple-blue)]/40 text-[var(--apple-blue)]")}
        aria-pressed={saved}
        onClick={() => void toggle(item)}
      >
        <Heart className={cn("size-4", saved && "fill-current")} />
        {saved
          ? isAr
            ? "محفوظ"
            : "Saved"
          : isAr
            ? "حفظ"
            : "Save"}
      </Button>
      {showPin && (
        <Button
          variant="ghost"
          size="icon-sm"
          aria-pressed={Boolean(savedItem?.pinned)}
          aria-label={savedItem?.pinned ? (isAr ? "إلغاء التثبيت" : "Unpin") : isAr ? "تثبيت" : "Pin"}
          title={savedItem?.pinned ? (isAr ? "إلغاء التثبيت" : "Unpin") : isAr ? "تثبيت" : "Pin"}
          onClick={() => void setPinned(item, !savedItem?.pinned)}
        >
          <Pin className={cn("size-4", savedItem?.pinned && "fill-current text-[var(--apple-blue)]")} />
        </Button>
      )}
    </div>
  );
}
