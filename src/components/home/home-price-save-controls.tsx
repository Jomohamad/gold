"use client";

import { useState } from "react";
import toast from "react-hot-toast";
import { EllipsisVertical, Heart, Loader2, Pin, Share2 } from "lucide-react";
import { useLanguage } from "@/contexts/language-context";
import { useSavedItems } from "@/hooks/use-personalization";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SharePriceImage, type ShareTarget } from "@/components/share/share-price-image";
import { cn } from "@/lib/utils";
import type { SavedItemInput } from "@/lib/user-saved-items";

interface HomePriceSaveControlsProps {
  item: SavedItemInput;
  /** The exact karat/coin this menu belongs to; sharing never widens scope. */
  shareTarget: ShareTarget;
}

/**
 * One accessible three-dot menu per homepage price card.
 *
 * Favourite, pin and share live in the menu instead of three permanent buttons
 * over the price. Favourite and pin stay independent: each action only changes
 * its own flag, so an item can be pinned without being favourited. The share
 * action opens a dialog whose only target is this card's karat/coin.
 */
export function HomePriceSaveControls({ item, shareTarget }: HomePriceSaveControlsProps) {
  const { lang } = useLanguage();
  const isAr = lang === "ar";
  const { isSaved, add, remove, setPinned, items } = useSavedItems();
  const saved = isSaved(item.item_type, item.item_key);
  const entry = items.find(
    (candidate) =>
      candidate.item_type === item.item_type && candidate.item_key === item.item_key
  );
  const [busy, setBusy] = useState<"save" | "pin" | null>(null);
  const [shareOpen, setShareOpen] = useState(false);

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
      // Pinning only changes the pin flag; it never adds a favourite.
      await setPinned(item, !entry?.pinned);
    });

  const menuLabel = isAr ? "خيارات العيار" : "Karat options";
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
  const shareLabel = isAr ? "مشاركة" : "Share";

  return (
    <div className="absolute end-2.5 top-2.5 z-10">
      <DropdownMenu>
        <DropdownMenuTrigger
          type="button"
          aria-label={menuLabel}
          title={menuLabel}
          disabled={busy !== null}
          className="flex size-7 items-center justify-center rounded-full border border-border bg-background/85 text-muted-foreground backdrop-blur transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 disabled:opacity-60"
        >
          {busy ? (
            <Loader2 className="size-3.5 animate-spin" />
          ) : (
            <EllipsisVertical className="size-4" />
          )}
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-44">
          <DropdownMenuItem
            disabled={busy !== null}
            onClick={() => {
              void onSave();
            }}
          >
            <Heart className={cn("size-4", saved && "fill-current text-[var(--apple-blue)]")} />
            <span>{saveLabel}</span>
            {saved && (
              <span className="ms-auto text-[11px] text-muted-foreground">
                {isAr ? "مفضّل" : "Saved"}
              </span>
            )}
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={busy !== null}
            onClick={() => {
              void onPin();
            }}
          >
            <Pin className={cn("size-4", entry?.pinned && "fill-current text-[var(--apple-blue)]")} />
            <span>{pinLabel}</span>
            {entry?.pinned && (
              <span className="ms-auto text-[11px] text-muted-foreground">
                {isAr ? "مثبّت" : "Pinned"}
              </span>
            )}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onClick={() => {
              setShareOpen(true);
            }}
          >
            <Share2 className="size-4" />
            <span>{shareLabel}</span>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      {/* The dialog is mounted once per card but only renders its hidden capture
          surface after mount; its only target is this card's own item. */}
      <SharePriceImage
        prices={[]}
        current={shareTarget}
        lastUpdate={shareTarget.value?.updatedAt ?? null}
        stale={shareTarget.value?.stale}
        open={shareOpen}
        onOpenChange={setShareOpen}
        hideTrigger
      />
    </div>
  );
}
