"use client";

import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import { useLanguage } from "@/contexts/language-context";
import { useCurrentUser } from "@/hooks/use-user";
import type { SavedItem, SavedItemInput, SavedItemType } from "@/lib/user-saved-items";
import {
  GUEST_SAVED_KEY,
  flagsOf,
  parseGuestSavedItems,
  savedItemKey,
  serializeGuestSavedItems,
  upsertGuestItem,
} from "@/lib/saved-items-core";
import type { UserPreferences, UserPreferencesPatch } from "@/lib/user-preferences";

function readGuestItems(): SavedItemInput[] {
  if (typeof window === "undefined") return [];
  try {
    return parseGuestSavedItems(localStorage.getItem(GUEST_SAVED_KEY)) as SavedItemInput[];
  } catch {
    return [];
  }
}

function writeGuestItems(items: SavedItemInput[]) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(GUEST_SAVED_KEY, serializeGuestSavedItems(items));
  } catch {
    // Storage can be full or blocked; the in-memory state still works.
  }
}

/**
 * One shared guest store.
 *
 * Several components can show save controls for the same page (every homepage
 * card, the header search and the ordering logic). Keeping guest items in
 * component state meant each instance saw a stale list and could overwrite the
 * others. A single external store keeps every instance in sync immediately and
 * still renders the same empty snapshot on the server, so hydration is safe.
 */
interface GuestSnapshot {
  items: SavedItemInput[];
  ready: boolean;
}

const EMPTY_GUEST_SNAPSHOT: GuestSnapshot = { items: [], ready: false };
let guestSnapshot: GuestSnapshot = EMPTY_GUEST_SNAPSHOT;
const guestListeners = new Set<() => void>();

function emitGuestChange() {
  for (const listener of guestListeners) listener();
}

function ensureGuestLoaded() {
  if (guestSnapshot.ready || typeof window === "undefined") return;
  guestSnapshot = { items: readGuestItems(), ready: true };
  emitGuestChange();
}

function subscribeGuest(listener: () => void) {
  guestListeners.add(listener);
  ensureGuestLoaded();
  return () => {
    guestListeners.delete(listener);
  };
}

function getGuestSnapshot(): GuestSnapshot {
  return guestSnapshot;
}

function getGuestServerSnapshot(): GuestSnapshot {
  return EMPTY_GUEST_SNAPSHOT;
}

function setGuestItems(items: SavedItemInput[]) {
  guestSnapshot = { items, ready: true };
  writeGuestItems(items);
  emitGuestChange();
}

function updateGuestItems(
  update: (previous: SavedItemInput[]) => SavedItemInput[]
) {
  setGuestItems(update(guestSnapshot.items));
}

async function jsonOrThrow(response: Response) {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error((data as { error?: string }).error ?? "Request failed");
  }
  return data;
}

function guestToSavedItem(item: SavedItemInput, index: number): SavedItem {
  const flags = flagsOf(item);
  return {
    id: -(index + 1),
    item_type: item.item_type,
    item_key: item.item_key,
    label_ar: item.label_ar ?? "",
    label_en: item.label_en ?? "",
    href: item.href,
    pinned: flags.pinned,
    favorite: flags.favorite,
    sort_order: item.sort_order ?? 0,
    created_at: "",
    updated_at: "",
  };
}

function sortSaved(items: SavedItem[]): SavedItem[] {
  return [...items].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    if (a.sort_order !== b.sort_order) return a.sort_order - b.sort_order;
    if (a.created_at !== b.created_at) return a.created_at < b.created_at ? 1 : -1;
    // Never return 0 for distinct rows: guest items share an empty created_at,
    // and a stable tie-breaker keeps their newest-first insertion order.
    return b.id - a.id;
  });
}

/**
 * Favourites and pins for signed-in members and guests.
 *
 * Guests write to localStorage; members read and write the database. On the
 * first render after sign-in the guest list is merged into the account once,
 * additively, and only removed from localStorage after the server confirms it.
 *
 * `pinned` and `favorite` are independent flags. Pinning never adds a
 * favourite, unpinning never removes one, and the same holds in reverse.
 */
export function useSavedItems() {
  const { lang } = useLanguage();
  const { data: user } = useCurrentUser();
  const queryClient = useQueryClient();
  const { items: guestItems, ready: guestReady } = useSyncExternalStore(
    subscribeGuest,
    getGuestSnapshot,
    getGuestServerSnapshot
  );
  const mergeStarted = useRef(false);

  const signedIn = Boolean(user);
  const queryKey = useMemo(() => ["saved-items", user?.id ?? "guest"], [user?.id]);

  const { data: serverItems = [], isLoading } = useQuery<SavedItem[]>({
    queryKey,
    enabled: signedIn,
    queryFn: async () => {
      const response = await fetch("/api/account/saved-items", { cache: "no-store" });
      const data = await jsonOrThrow(response);
      return (data as { items: SavedItem[] }).items ?? [];
    },
  });

  // One-way, once-per-session merge of local saved items into the account.
  useEffect(() => {
    if (!signedIn || !guestReady || mergeStarted.current) return;
    if (guestItems.length === 0) return;
    mergeStarted.current = true;
    const local = guestItems;
    void (async () => {
      try {
        const response = await fetch("/api/account/saved-items/merge", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ items: local }),
        });
        const data = await jsonOrThrow(response);
        setGuestItems([]);
        queryClient.setQueryData(queryKey, (data as { items: SavedItem[] }).items ?? []);
        if (local.length > 0) {
          toast.success(
            lang === "ar"
              ? `تم دمج ${local.length} من العناصر المحفوظة في حسابك`
              : `Merged ${local.length} saved item(s) into your account`
          );
        }
      } catch {
        // Keep the local list when the merge fails; the next sign-in retries.
        mergeStarted.current = false;
      }
    })();
  }, [signedIn, guestReady, guestItems, queryKey, queryClient, lang]);

  const items = useMemo(() => {
    if (signedIn) return sortSaved(serverItems);
    return sortSaved(guestItems.map(guestToSavedItem));
  }, [signedIn, serverItems, guestItems]);

  const favoriteKeys = useMemo(
    () => new Set(items.filter((item) => item.favorite).map(savedItemKey)),
    [items]
  );
  const pinnedKeys = useMemo(
    () => new Set(items.filter((item) => item.pinned).map(savedItemKey)),
    [items]
  );

  /** True only for favourites; a pin-only row is not "saved". */
  const isSaved = useCallback(
    (itemType: SavedItemType, itemKey: string) => favoriteKeys.has(`${itemType}:${itemKey}`),
    [favoriteKeys]
  );

  const isPinned = useCallback(
    (itemType: SavedItemType, itemKey: string) => pinnedKeys.has(`${itemType}:${itemKey}`),
    [pinnedKeys]
  );

  const add = useCallback(
    async (input: SavedItemInput) => {
      if (signedIn) {
        const response = await fetch("/api/account/saved-items", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          // Additive: the server keeps an existing pin untouched.
          body: JSON.stringify({
            item_type: input.item_type,
            item_key: input.item_key,
            label_ar: input.label_ar,
            label_en: input.label_en,
            href: input.href,
            favorite: true,
          }),
        });
        const data = await jsonOrThrow(response);
        queryClient.setQueryData(queryKey, (data as { items: SavedItem[] }).items ?? []);
      } else {
        updateGuestItems((prev) => upsertGuestItem(prev, input, { favorite: true }) as SavedItemInput[]);
      }
      toast.success(lang === "ar" ? "أُضيف إلى المفضلة" : "Added to favourites");
    },
    [signedIn, queryKey, queryClient, lang]
  );

  const remove = useCallback(
    async (itemType: SavedItemType, itemKey: string) => {
      if (signedIn) {
        const response = await fetch("/api/account/saved-items", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          // Only the favourite flag changes; a pinned row stays pinned.
          body: JSON.stringify({ item_type: itemType, item_key: itemKey, favorite: false }),
        });
        const data = await jsonOrThrow(response);
        queryClient.setQueryData(queryKey, (data as { items: SavedItem[] }).items ?? []);
      } else {
        updateGuestItems((prev) => {
          const existing = prev.find(
            (item) => item.item_type === itemType && item.item_key === itemKey
          );
          if (!existing) return prev;
          return upsertGuestItem(prev, existing, { favorite: false }) as SavedItemInput[];
        });
      }
      toast.success(lang === "ar" ? "أُزيل من المفضلة" : "Removed from favourites");
    },
    [signedIn, queryKey, queryClient, lang]
  );

  const toggle = useCallback(
    async (input: SavedItemInput) => {
      if (isSaved(input.item_type, input.item_key)) {
        await remove(input.item_type, input.item_key);
      } else {
        await add(input);
      }
    },
    [isSaved, add, remove]
  );

  const setPinned = useCallback(
    async (input: SavedItemInput, pinned: boolean) => {
      if (signedIn) {
        const response = await fetch("/api/account/saved-items", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          // Only the pin flag changes; the favourite flag keeps its value.
          body: JSON.stringify({
            item_type: input.item_type,
            item_key: input.item_key,
            label_ar: input.label_ar,
            label_en: input.label_en,
            href: input.href,
            pinned,
          }),
        });
        const data = await jsonOrThrow(response);
        queryClient.setQueryData(queryKey, (data as { items: SavedItem[] }).items ?? []);
      } else {
        updateGuestItems((prev) => upsertGuestItem(prev, input, { pinned }) as SavedItemInput[]);
      }
    },
    [signedIn, queryKey, queryClient]
  );

  const pinned = useMemo(() => items.filter((item) => item.pinned), [items]);
  const favourites = useMemo(() => items.filter((item) => item.favorite), [items]);

  return {
    items,
    pinned,
    favourites,
    isSaved,
    isPinned,
    add,
    remove,
    toggle,
    setPinned,
    isLoading: signedIn ? isLoading : !guestReady,
    signedIn,
  };
}

/* -------------------------------------------------------------------------- */
/* Preferences                                                                */
/* -------------------------------------------------------------------------- */

const DEFAULT_PREFERENCES: UserPreferences = {
  language: "",
  theme: "",
  notification_push: true,
  notification_in_app: true,
  notification_price_alerts: true,
  privacy_show_activity: true,
  privacy_show_profile: true,
  updated_at: null,
};

export function usePreferences(enabled = true) {
  const queryClient = useQueryClient();
  const { data: user } = useCurrentUser();
  const signedIn = Boolean(user) && enabled;

  const query = useQuery<UserPreferences>({
    queryKey: ["user-preferences", user?.id ?? "guest"],
    enabled: signedIn,
    queryFn: async () => {
      const response = await fetch("/api/account/preferences", { cache: "no-store" });
      const data = await jsonOrThrow(response);
      return (data as { preferences: UserPreferences }).preferences;
    },
  });

  const mutation = useMutation({
    mutationFn: async (patch: UserPreferencesPatch) => {
      const response = await fetch("/api/account/preferences", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const data = await jsonOrThrow(response);
      return (data as { preferences: UserPreferences }).preferences;
    },
    onSuccess: (preferences) => {
      queryClient.setQueryData(["user-preferences", user?.id ?? "guest"], preferences);
    },
  });

  return {
    preferences: query.data ?? DEFAULT_PREFERENCES,
    isLoading: signedIn ? query.isLoading : false,
    signedIn,
    update: mutation.mutateAsync,
    isSaving: mutation.isPending,
  };
}
