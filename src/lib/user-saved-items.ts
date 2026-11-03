import { getDb, ensureInitialized } from "./db";
import {
  MAX_SAVED_ITEMS,
  SAVED_ITEM_TYPES,
  applyFlags,
  flagsFromRow,
  isSavedItemType,
  keepsRow,
  readFavoriteFlag,
  type SavedItemFlags,
  type SavedItemFlagsPatch,
  type SavedItemType,
} from "./saved-items-core";

export { SAVED_ITEM_TYPES, isSavedItemType };
export type { SavedItemType };

/**
 * Favourites and pinned shortcuts.
 *
 * `pinned` and `favorite` are independent flags: pinning never adds a favourite
 * and favouriting never pins. A row with neither flag is deleted.
 *
 * `item_key` is the stable identifier used by the source page (a karat like
 * "21K", a currency code like "USD", a manufacturer slug, an article id). It is
 * never a display label, so the same item saved in Arabic and English cannot
 * become two rows and a rename cannot orphan a favourite.
 */
export interface SavedItem {
  id: number;
  item_type: SavedItemType;
  item_key: string;
  label_ar: string;
  label_en: string;
  href: string;
  pinned: boolean;
  favorite: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface SavedItemInput {
  item_type: SavedItemType;
  item_key: string;
  label_ar?: string;
  label_en?: string;
  href: string;
  pinned?: boolean;
  favorite?: boolean;
  sort_order?: number;
}

const MAX_KEY = 120;
const MAX_LABEL = 160;
const MAX_HREF = 500;

/** Rejects absolute/external URLs so a saved item can only point inside the site. */
export function safeHref(value: unknown): string {
  const raw = String(value ?? "").trim();
  if (!raw.startsWith("/") || raw.startsWith("//") || raw.includes("\\")) return "/";
  return raw.slice(0, MAX_HREF);
}

function cleanLabel(value: unknown): string {
  return String(value ?? "")
    .replace(/[<>]/g, "")
    .trim()
    .slice(0, MAX_LABEL);
}

export function normalizeSavedItemInput(input: SavedItemInput): SavedItemInput | null {
  if (!isSavedItemType(input.item_type)) return null;
  const itemKey = String(input.item_key ?? "").trim().slice(0, MAX_KEY);
  if (!itemKey) return null;
  return {
    item_type: input.item_type,
    item_key: itemKey,
    label_ar: cleanLabel(input.label_ar),
    label_en: cleanLabel(input.label_en),
    href: safeHref(input.href),
    pinned: input.pinned === true,
    // A request that predates the split only ever meant "save as favourite".
    favorite: readFavoriteFlag(input.favorite),
    sort_order: Number.isFinite(Number(input.sort_order)) ? Number(input.sort_order) : 0,
  };
}

function mapRow(row: Record<string, unknown>): SavedItem {
  return {
    id: Number(row.id),
    item_type: String(row.item_type) as SavedItemType,
    item_key: String(row.item_key ?? ""),
    label_ar: String(row.label_ar ?? ""),
    label_en: String(row.label_en ?? ""),
    href: String(row.href ?? "/"),
    ...flagsFromRow(row),
    sort_order: Number(row.sort_order ?? 0),
    created_at: String(row.created_at ?? ""),
    updated_at: String(row.updated_at ?? ""),
  };
}

export async function listSavedItems(userId: number): Promise<SavedItem[]> {
  await ensureInitialized();
  const db = getDb();
  const res = await db.execute(
    `SELECT * FROM user_saved_items
     WHERE user_id = ?
     ORDER BY pinned DESC, sort_order ASC, created_at DESC
     LIMIT ?`,
    [userId, MAX_SAVED_ITEMS]
  );
  return (res.rows as Record<string, unknown>[]).map(mapRow);
}

export async function countSavedItems(userId: number): Promise<number> {
  await ensureInitialized();
  const db = getDb();
  const res = await db.execute("SELECT COUNT(*) AS c FROM user_saved_items WHERE user_id = ?", [userId]);
  return Number((res.rows[0] as Record<string, unknown> | undefined)?.c ?? 0);
}

/**
 * Adds one favourite. Additive only: an existing pin and an existing favourite
 * are both kept, so saving an item never changes its pin state.
 */
export async function saveItem(userId: number, input: SavedItemInput): Promise<SavedItem | null> {
  const clean = normalizeSavedItemInput(input);
  if (!clean) return null;
  if ((await countSavedItems(userId)) >= MAX_SAVED_ITEMS) {
    const exists = await savedItemExists(userId, clean.item_type, clean.item_key);
    if (!exists) return null;
  }
  await ensureInitialized();
  const db = getDb();
  const ts = new Date().toISOString();
  await db.execute(
    `INSERT INTO user_saved_items
       (user_id, item_type, item_key, label_ar, label_en, href, pinned, favorite, sort_order, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id, item_type, item_key) DO UPDATE SET
       label_ar = CASE WHEN excluded.label_ar <> '' THEN excluded.label_ar ELSE user_saved_items.label_ar END,
       label_en = CASE WHEN excluded.label_en <> '' THEN excluded.label_en ELSE user_saved_items.label_en END,
       href = excluded.href,
       pinned = MAX(user_saved_items.pinned, excluded.pinned),
       favorite = MAX(user_saved_items.favorite, excluded.favorite),
       sort_order = excluded.sort_order,
       updated_at = excluded.updated_at`,
    [
      userId,
      clean.item_type,
      clean.item_key,
      clean.label_ar ?? "",
      clean.label_en ?? "",
      clean.href,
      clean.pinned ? 1 : 0,
      clean.favorite ? 1 : 0,
      clean.sort_order ?? 0,
      ts,
      ts,
    ]
  );
  return getSavedItem(userId, clean.item_type, clean.item_key);
}

async function savedItemExists(
  userId: number,
  itemType: SavedItemType,
  itemKey: string
): Promise<boolean> {
  await ensureInitialized();
  const db = getDb();
  const res = await db.execute(
    "SELECT 1 FROM user_saved_items WHERE user_id = ? AND item_type = ? AND item_key = ?",
    [userId, itemType, itemKey]
  );
  return res.rows.length > 0;
}

export async function getSavedItem(
  userId: number,
  itemType: SavedItemType,
  itemKey: string
): Promise<SavedItem | null> {
  await ensureInitialized();
  const db = getDb();
  const res = await db.execute(
    "SELECT * FROM user_saved_items WHERE user_id = ? AND item_type = ? AND item_key = ?",
    [userId, itemType, itemKey]
  );
  const row = res.rows[0] as Record<string, unknown> | undefined;
  return row ? mapRow(row) : null;
}

export async function removeSavedItem(
  userId: number,
  itemType: SavedItemType,
  itemKey: string
): Promise<boolean> {
  await ensureInitialized();
  const db = getDb();
  const res = await db.execute(
    "DELETE FROM user_saved_items WHERE user_id = ? AND item_type = ? AND item_key = ?",
    [userId, itemType, itemKey]
  );
  return Number(res.rowsAffected ?? 0) > 0;
}

/**
 * Applies a pin and/or favourite change to one item.
 *
 * The patch is authoritative for the flags it contains; the other flag keeps
 * its stored value. Pinning an unsaved item creates a pin-only row
 * (`favorite = false`). Clearing the last remaining flag deletes the row.
 */
export async function setSavedItemState(
  userId: number,
  input: SavedItemInput,
  patch: SavedItemFlagsPatch & { sort_order?: number }
): Promise<SavedItem | null> {
  const clean = normalizeSavedItemInput(input);
  if (!clean) return null;

  const existing = await getSavedItem(userId, clean.item_type, clean.item_key);
  const current: SavedItemFlags = existing
    ? { pinned: existing.pinned, favorite: existing.favorite }
    : { pinned: false, favorite: false };
  const flags = applyFlags(current, patch);

  if (!keepsRow(flags)) {
    if (existing) await removeSavedItem(userId, clean.item_type, clean.item_key);
    return null;
  }

  await ensureInitialized();
  const db = getDb();
  const ts = new Date().toISOString();

  if (!existing) {
    if ((await countSavedItems(userId)) >= MAX_SAVED_ITEMS) return null;
    await db.execute(
      `INSERT INTO user_saved_items
         (user_id, item_type, item_key, label_ar, label_en, href, pinned, favorite, sort_order, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        userId,
        clean.item_type,
        clean.item_key,
        clean.label_ar ?? "",
        clean.label_en ?? "",
        clean.href,
        flags.pinned ? 1 : 0,
        flags.favorite ? 1 : 0,
        patch.sort_order ?? clean.sort_order ?? 0,
        ts,
        ts,
      ]
    );
    return getSavedItem(userId, clean.item_type, clean.item_key);
  }

  const sets = ["pinned = ?", "favorite = ?", "updated_at = ?"];
  const args: Array<string | number> = [flags.pinned ? 1 : 0, flags.favorite ? 1 : 0, ts];
  if (patch.sort_order !== undefined) {
    sets.push("sort_order = ?");
    args.push(Number.isFinite(patch.sort_order) ? patch.sort_order : 0);
  }
  args.push(userId, clean.item_type, clean.item_key);
  await db.execute(
    `UPDATE user_saved_items SET ${sets.join(", ")} WHERE user_id = ? AND item_type = ? AND item_key = ?`,
    args
  );
  return getSavedItem(userId, clean.item_type, clean.item_key);
}

/**
 * Merges a guest's local saved items into the signed-in account.
 *
 * The merge is additive and idempotent: each flag is unioned with the stored
 * value (MAX), labels are only filled when empty, and nothing is removed. A
 * pin-only guest item stays pin-only — synchronization never turns a pin into
 * a favourite or the other way round.
 */
export async function mergeSavedItems(
  userId: number,
  items: SavedItemInput[]
): Promise<{ items: SavedItem[]; merged: number }> {
  await ensureInitialized();
  const db = getDb();
  const clean = items
    .map(normalizeSavedItemInput)
    .filter((item): item is SavedItemInput => item !== null)
    .slice(0, MAX_SAVED_ITEMS);

  if (clean.length === 0) {
    return { items: await listSavedItems(userId), merged: 0 };
  }

  const ts = new Date().toISOString();
  const currentCount = await countSavedItems(userId);
  const remaining = Math.max(0, MAX_SAVED_ITEMS - currentCount);
  const accepted = clean.slice(0, remaining);
  let merged = 0;

  const statements = accepted.map((item) => ({
    sql: `INSERT INTO user_saved_items
            (user_id, item_type, item_key, label_ar, label_en, href, pinned, favorite, sort_order, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(user_id, item_type, item_key) DO UPDATE SET
            label_ar = CASE WHEN user_saved_items.label_ar = '' THEN excluded.label_ar ELSE user_saved_items.label_ar END,
            label_en = CASE WHEN user_saved_items.label_en = '' THEN excluded.label_en ELSE user_saved_items.label_en END,
            pinned = MAX(user_saved_items.pinned, excluded.pinned),
            favorite = MAX(user_saved_items.favorite, excluded.favorite),
            updated_at = excluded.updated_at`,
    args: [
      userId,
      item.item_type,
      item.item_key,
      item.label_ar ?? "",
      item.label_en ?? "",
      item.href,
      item.pinned ? 1 : 0,
      item.favorite ? 1 : 0,
      item.sort_order ?? 0,
      ts,
      ts,
    ],
  }));

  if (statements.length > 0) {
    await db.batch(statements, "write");
    merged = accepted.length;
  }

  return { items: await listSavedItems(userId), merged };
}
