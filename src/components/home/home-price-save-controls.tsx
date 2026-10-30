"use client";

import { useState } from "react";
import toast from "react-hot-toast";
import { Heart, Loader2, Pin } from "lucide-react";
import { useLanguage } from "@/contexts/language-context";
import { useSavedItems } from "@/hooks/use-personalization";
import { cn } from "@/lib/utils";
import type { SavedItemInput } from "@/lib/user-saved-items";

/**
 * Compact favourite + pin controls drawn over a homepage price card.
 *
 * They sit outside the card's link so tapping one never navigates. A first pin
 * tap also saves the item, so pinning from the homepage is a single action; a
 * second tap unpins without removing the favourite. Failures are reported and
 * never shown as success.
 */
export function HomePriceSaveControls({ item }: { item: SavedItemInput }) {
  const { lang } = useLanguage();
  const isAr = lang === "ar";
  const { isSaved, add, remove, setPinned, items } = useSavedItems();
  const saved = isSaved(item.item_type, item.item_key);
  const entry = items.find(
    (candidate) =>
      candidate.item_type === item.item_type && candidate.item_key === item.item_key
  );
  const [busy, setBusy] = useState<"save" | "pin" | null>(null);

  const run = async (kind: "save" | "pin", action: () => Promise<void>) => {
    if (busy) return;
    setBusy(kind);
    try {
      await action();
    } catch {
      toast.error(isAr ? "تعذّر تحديث المفضلة" : "Could not update your saved items");
    } finally {
      setBusy(null);
    }
  };

  const onSave = () =>
    run("save", async () => {
      if (saved) await remove(item.item_type, item.item_key);
      else await add(item);
    });

  const onPin = () =>
    run("pin", async () => {
      // `setPinned` itself adds the favourite when the item is not saved yet,
      // so a single tap always results in a pinned + saved item.
      await setPinned(item, !entry?.pinned);
    });

  const saveLabel = saved
    ? isAr
      ? "إزالة من المفضلة"
      : "Remove from favourites"
    : isAr
      ? "إضافة إلى المفضلة"
      : "Add to favourites";
  const pinLabel = entry?.pinned
    ? isAr
      ? "إلغاء التثبيت"
      : "Unpin"
    : isAr
      ? "تثبيت"
      : "Pin";

  return (
    <div className="absolute end-2.5 top-2.5 z-10 flex items-center gap-1">
      <button
        type="button"
        onClick={onSave}
        disabled={busy !== null}
        aria-pressed={saved}
        aria-label={saveLabel}
        title={saveLabel}
        className={cn(
          "flex size-7 items-center justify-center rounded-full border bg-background/85 backdrop-blur transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/60",
          saved
            ? "border-gold/50 text-gold"
            : "border-border/70 text-muted-foreground hover:text-foreground"
        )}
      >
        {busy === "save" ? (
          <Loader2 className="size-3.5 animate-spin" />
        ) : (
          <Heart className={cn("size-3.5", saved && "fill-current")} />
        )}
      </button>
      <button
        type="button"
        onClick={onPin}
        disabled={busy !== null}
        aria-pressed={Boolean(entry?.pinned)}
        aria-label={pinLabel}
        title={pinLabel}
        className={cn(
          "flex size-7 items-center justify-center rounded-full border bg-background/85 backdrop-blur transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/60",
          entry?.pinned
            ? "border-gold/50 text-gold"
            : "border-border/70 text-muted-foreground hover:text-foreground"
        )}
      >
        {busy === "pin" ? (
          <Loader2 className="size-3.5 animate-spin" />
        ) : (
          <Pin className={cn("size-3.5", entry?.pinned && "fill-current")} />
        )}
      </button>
    </div>
  );
}
