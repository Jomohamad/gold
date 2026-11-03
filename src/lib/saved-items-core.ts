/**
 * Pure pin/favourite state logic.
 *
 * A saved row carries two independent flags:
 *   - `pinned`   — the item is pinned to the top / promoted in search.
 *   - `favorite` — the item is in the member's favourites list.
 *
 * Neither flag implies the other. A row can be pin-only, favourite-only, both
 * or neither (in which case no row is kept). Keeping the rules here means the
 * guest store, the server and the tests all use the same definitions.
 */

export const SAVED_ITEM_TYPES = [
  "karat",
  "coin",
  "currency",
  "manufacturer",
  "product",
  "news",
  "comparison",
] as const;

export type SavedItemType = (typeof SAVED_ITEM_TYPES)[number];

export const GUEST_SAVED_KEY = "egold_saved_items_v1";
export const MAX_SAVED_ITEMS = 200;

export interface SavedItemFlags {
  pinned: boolean;
  favorite: boolean;
}

export type SavedItemFlagsPatch = {
  pinned?: boolean;
  favorite?: boolean;
};

/** A row with neither flag is deleted; there is nothing left to show. */
export const NO_FLAGS: SavedItemFlags = { pinned: false, favorite: false };

export function isSavedItemType(value: unknown): value is SavedItemType {
  return typeof value === "string" && (SAVED_ITEM_TYPES as readonly string[]).includes(value);
}

export function savedItemKey(item: { item_type: string; item_key: string }): string {
  return `${item.item_type}:${item.item_key}`;
}

/**
 * Applies only the flags present in the patch. This is the single rule that
 * keeps pinning and favouriting independent: `{ pinned: true }` never touches
 * `favorite`, and `{ favorite: false }` never touches `pinned`.
 */
export function applyFlags(flags: SavedItemFlags, patch: SavedItemFlagsPatch): SavedItemFlags {
  return {
    pinned: patch.pinned ?? flags.pinned,
    favorite: patch.favorite ?? flags.favorite,
  };
}

/** Guest-to-account sync keeps both states (union) and never converts one into the other. */
export function mergeFlags(a: SavedItemFlags, b: SavedItemFlags): SavedItemFlags {
  return { pinned: a.pinned || b.pinned, favorite: a.favorite || b.favorite };
}

export function keepsRow(flags: SavedItemFlags): boolean {
  return flags.pinned || flags.favorite;
}

/**
 * Guest rows written before the flags were separated have no `favorite` field.
 * They only existed because the member saved a favourite, so a missing value
 * means `true`; an explicit `false` (pin-only row) always stays `false`.
 */
export function readFavoriteFlag(value: unknown): boolean {
  if (value === undefined || value === null) return true;
  return value === true || value === 1;
}

export function flagsOf(item: { pinned?: boolean; favorite?: boolean }): SavedItemFlags {
  return { pinned: item.pinned === true, favorite: readFavoriteFlag(item.favorite) };
}

/** Row → flags, with the same legacy default for databases created before the column existed. */
export function flagsFromRow(row: { pinned?: unknown; favorite?: unknown }): SavedItemFlags {
  return {
    pinned: Number(row.pinned ?? 0) === 1,
    favorite: Number(row.favorite ?? 1) === 1,
  };
}

export interface SavedItemLike {
  item_type: string;
  item_key: string;
  label_ar?: string;
  label_en?: string;
  href: string;
  pinned?: boolean;
  favorite?: boolean;
  sort_order?: number;
}

/**
 * Guest local-storage parsing. Invalid entries are dropped, duplicate keys keep
 * their first occurrence, and the two flags are normalised independently.
 */
export function parseGuestSavedItems(raw: string | null): SavedItemLike[] {
  if (!raw) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];

  const items: SavedItemLike[] = [];
  const seen = new Set<string>();
  for (const entry of parsed) {
    if (!entry || typeof entry !== "object") continue;
    const candidate = entry as Record<string, unknown>;
    if (
      typeof candidate.item_type !== "string" ||
      typeof candidate.item_key !== "string" ||
      typeof candidate.href !== "string" ||
      !isSavedItemType(candidate.item_type)
    ) {
      continue;
    }
    const key = savedItemKey(candidate as { item_type: string; item_key: string });
    if (seen.has(key)) continue;
    seen.add(key);
    items.push({
      item_type: candidate.item_type,
      item_key: candidate.item_key,
      label_ar: typeof candidate.label_ar === "string" ? candidate.label_ar : undefined,
      label_en: typeof candidate.label_en === "string" ? candidate.label_en : undefined,
      href: candidate.href,
      pinned: candidate.pinned === true,
      favorite: readFavoriteFlag(candidate.favorite),
      sort_order: typeof candidate.sort_order === "number" ? candidate.sort_order : undefined,
    });
  }
  return items;
}

export function serializeGuestSavedItems(items: SavedItemLike[]): string {
  return JSON.stringify(items.slice(0, MAX_SAVED_ITEMS));
}

/**
 * Inserts or updates one guest row. Existing labels/href are kept when the new
 * input does not provide them, and only the patched flag changes.
 */
export function upsertGuestItem(
  items: SavedItemLike[],
  input: SavedItemLike,
  patch: SavedItemFlagsPatch
): SavedItemLike[] {
  const key = savedItemKey(input);
  const existing = items.find((item) => savedItemKey(item) === key);
  const flags = applyFlags(existing ? flagsOf(existing) : NO_FLAGS, patch);
  const rest = items.filter((item) => savedItemKey(item) !== key);
  if (!keepsRow(flags)) return rest;
  return [
    {
      item_type: input.item_type,
      item_key: input.item_key,
      label_ar: input.label_ar ?? existing?.label_ar,
      label_en: input.label_en ?? existing?.label_en,
      href: input.href || existing?.href || "/",
      pinned: flags.pinned,
      favorite: flags.favorite,
      sort_order: input.sort_order ?? existing?.sort_order,
    },
    ...rest,
  ].slice(0, MAX_SAVED_ITEMS);
}
