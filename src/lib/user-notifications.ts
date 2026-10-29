import { getDb, ensureInitialized } from "./db";

export interface UserNotification {
  id: number;
  user_id: number;
  type: string;
  title_ar: string;
  title_en: string;
  body_ar: string;
  body_en: string;
  url: string;
  lang: string;
  read_at: string | null;
  created_at: string;
}

function now() {
  return new Date().toISOString();
}

function mapRow(row: Record<string, unknown>): UserNotification {
  return {
    id: Number(row.id),
    user_id: Number(row.user_id),
    type: String(row.type ?? "info"),
    title_ar: String(row.title_ar ?? ""),
    title_en: String(row.title_en ?? ""),
    body_ar: String(row.body_ar ?? ""),
    body_en: String(row.body_en ?? ""),
    url: String(row.url ?? "/"),
    lang: String(row.lang ?? "ar"),
    read_at: row.read_at ? String(row.read_at) : null,
    created_at: String(row.created_at ?? ""),
  };
}

export async function createUserNotification(input: {
  userId: number;
  type: string;
  titleAr: string;
  titleEn: string;
  bodyAr: string;
  bodyEn: string;
  url?: string;
  lang?: string;
  eventKey?: string;
}): Promise<UserNotification | null> {
  await ensureInitialized();
  const db = getDb();
  try {
    const res = await db.execute(
      `INSERT OR IGNORE INTO user_notifications (user_id, type, title_ar, title_en, body_ar, body_en, url, lang, event_key, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        input.userId,
        input.type,
        input.titleAr,
        input.titleEn,
        input.bodyAr,
        input.bodyEn,
        input.url || "/",
        input.lang || "ar",
        input.eventKey || null,
        now(),
      ]
    );
    if (Number(res.rowsAffected || 0) === 0) {
      if (input.eventKey) {
        const existing = await db.execute("SELECT * FROM user_notifications WHERE event_key = ?", [input.eventKey]);
        if (existing.rows[0]) return mapRow(existing.rows[0] as Record<string, unknown>);
      }
      return null;
    }
    const id = Number(res.lastInsertRowid);
    const row = await db.execute("SELECT * FROM user_notifications WHERE id = ?", [id]);
    if (!row.rows[0]) return null;
    return mapRow(row.rows[0] as Record<string, unknown>);
  } catch (e) {
    console.error("[user-notifications] create error", e);
    return null;
  }
}

export async function listUserNotifications(
  userId: number,
  limit = 50,
  viewerLang?: "ar" | "en"
): Promise<{ items: Array<UserNotification & { title: string; body: string }>; unread: number }> {
  await ensureInitialized();
  const db = getDb();
  const res = await db.execute(
    "SELECT * FROM user_notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT ?",
    [userId, limit]
  );
  const rows = res.rows as Record<string, unknown>[];
  const items = rows.map((r) => {
    const n = mapRow(r);
    // Prefer the language the viewer is using right now; fall back to the
    // language that was stored with the event.
    const lang = viewerLang ?? (n.lang === "en" ? "en" : "ar");
    return { ...n, title: lang === "ar" ? n.title_ar : n.title_en, body: lang === "ar" ? n.body_ar : n.body_en };
  });
  const unreadRes = await db.execute(
    "SELECT COUNT(*) as c FROM user_notifications WHERE user_id = ? AND read_at IS NULL",
    [userId]
  );
  const unread = Number((unreadRes.rows[0] as Record<string, unknown>)?.c ?? 0);
  return { items, unread };
}

export async function markUserNotificationRead(userId: number, id: number): Promise<void> {
  await ensureInitialized();
  const db = getDb();
  await db.execute("UPDATE user_notifications SET read_at = ? WHERE id = ? AND user_id = ?", [now(), id, userId]);
}

export async function markAllUserNotificationsRead(userId: number): Promise<number> {
  await ensureInitialized();
  const db = getDb();
  const res = await db.execute("UPDATE user_notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL", [now(), userId]);
  return Number(res.rowsAffected || 0);
}
