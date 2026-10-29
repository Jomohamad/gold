import { getDb, ensureInitialized } from "./db";

/**
 * Favourites and pinned shortcuts.
 *
 * `item_key` is the stable identifier used by the source page (a karat like
 * "21K", a currency code like "USD", a manufacturer slug, an article id). It is
 * never a display label, so the same item saved in Arabic and English cannot
 * become two rows and a rename cannot orphan a favourite.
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

export interface SavedItem {
  id: number;
  item_type: SavedItemType;
  item_key: string;
  label_ar: string;
  label_en: string;
  href: string;
  pinned: boolean;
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
  sort_order?: number;
}

const MAX_ITEMS_PER_USER = 200;
const MAX_KEY = 120;
const MAX_LABEL = 160;
const MAX_HREF = 500;

export function isSavedItemType(value: unknown): value is SavedItemType {
  return typeof value === "string" && (SAVED_ITEM_TYPES as readonly string[]).includes(value);
}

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
    pinned: Boolean(input.pinned),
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
    pinned: Number(row.pinned ?? 0) === 1,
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
    [userId, MAX_ITEMS_PER_USER]
  );
  return (res.rows as Record<string, unknown>[]).map(mapRow);
}

export async function countSavedItems(userId: number): Promise<number> {
  await ensureInitialized();
  const db = getDb();
  const res = await db.execute("SELECT COUNT(*) AS c FROM user_saved_items WHERE user_id = ?", [userId]);
  return Number((res.rows[0] as Record<string, unknown> | undefined)?.c ?? 0);
}

/** Adds or updates one saved item. The unique index makes this idempotent. */
export async function saveItem(userId: number, input: SavedItemInput): Promise<SavedItem | null> {
  const clean = normalizeSavedItemInput(input);
  if (!clean) return null;
  if ((await countSavedItems(userId)) >= MAX_ITEMS_PER_USER) {
    const exists = await savedItemExists(userId, clean.item_type, clean.item_key);
    if (!exists) return null;
  }
  await ensureInitialized();
  const db = getDb();
  const ts = new Date().toISOString();
  await db.execute(
    `INSERT INTO user_saved_items
       (user_id, item_type, item_key, label_ar, label_en, href, pinned, sort_order, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id, item_type, item_key) DO UPDATE SET
       label_ar = CASE WHEN excluded.label_ar <> '' THEN excluded.label_ar ELSE user_saved_items.label_ar END,
       label_en = CASE WHEN excluded.label_en <> '' THEN excluded.label_en ELSE user_saved_items.label_en END,
       href = excluded.href,
       pinned = excluded.pinned,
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

export async function updateSavedItem(
  userId: number,
  itemType: SavedItemType,
  itemKey: string,
  patch: { pinned?: boolean; sort_order?: number }
): Promise<SavedItem | null> {
  await ensureInitialized();
  const db = getDb();
  const sets: string[] = ["updated_at = ?"];
  const args: Array<string | number> = [new Date().toISOString()];
  if (patch.pinned !== undefined) {
    sets.push("pinned = ?");
    args.push(patch.pinned ? 1 : 0);
  }
  if (patch.sort_order !== undefined) {
    sets.push("sort_order = ?");
    args.push(Number.isFinite(patch.sort_order) ? patch.sort_order : 0);
  }
  args.push(userId, itemType, itemKey);
  await db.execute(
    `UPDATE user_saved_items SET ${sets.join(", ")} WHERE user_id = ? AND item_type = ? AND item_key = ?`,
    args
  );
  return getSavedItem(userId, itemType, itemKey);
}

/**
 * Merges a guest's local favourites into the signed-in account.
 *
 * The merge is additive and idempotent: an item already saved on the account is
 * kept (its labels are only filled when empty) and an item pinned locally stays
 * pinned. It never removes anything the member saved while signed in.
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
    .slice(0, MAX_ITEMS_PER_USER);

  if (clean.length === 0) {
    return { items: await listSavedItems(userId), merged: 0 };
  }

  const ts = new Date().toISOString();
  const currentCount = await countSavedItems(userId);
  const remaining = Math.max(0, MAX_ITEMS_PER_USER - currentCount);
  const accepted = clean.slice(0, remaining);
  let merged = 0;

  const statements = accepted.map((item) => ({
    sql: `INSERT INTO user_saved_items
            (user_id, item_type, item_key, label_ar, label_en, href, pinned, sort_order, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(user_id, item_type, item_key) DO UPDATE SET
            label_ar = CASE WHEN user_saved_items.label_ar = '' THEN excluded.label_ar ELSE user_saved_items.label_ar END,
            label_en = CASE WHEN user_saved_items.label_en = '' THEN excluded.label_en ELSE user_saved_items.label_en END,
            pinned = MAX(user_saved_items.pinned, excluded.pinned),
            updated_at = excluded.updated_at`,
    args: [
      userId,
      item.item_type,
      item.item_key,
      item.label_ar ?? "",
      item.label_en ?? "",
      item.href,
      item.pinned ? 1 : 0,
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
