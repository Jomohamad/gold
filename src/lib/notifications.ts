import { getDb, ensureInitialized } from "./db";

export type NotificationType = "new" | "update" | "warning" | "general";
export type NotificationAudience = "all" | "members" | "guests";
export type NotificationDeliveryStatus =
  | "not_requested"
  | "queued"
  | "sent"
  | "partial"
  | "failed"
  | "no_subscribers";

export interface Notification {
  id: number;
  title_ar: string;
  title_en: string;
  body_ar: string;
  body_en: string;
  type: NotificationType;
  is_published: number;
  published_at: string | null;
  created_at: string;
  updated_at: string;
  audience: NotificationAudience;
  send_push: number;
  push_sent: number;
  push_failed: number;
  delivery_status: NotificationDeliveryStatus;
  delivered_at: string | null;
  created_by: string;
}

export interface PublicNotification {
  id: number;
  title: string;
  body: string;
  type: NotificationType;
  created_at: string;
  published_at: string | null;
  read: boolean;
}

function now() {
  return new Date().toISOString();
}

function rowToNotification(row: Record<string, unknown>): Notification {
  return {
    id: Number(row.id),
    title_ar: String(row.title_ar ?? ""),
    title_en: String(row.title_en ?? ""),
    body_ar: String(row.body_ar ?? ""),
    body_en: String(row.body_en ?? ""),
    type: String(row.type ?? "general") as NotificationType,
    is_published: Number(row.is_published ?? 0),
    published_at: row.published_at ? String(row.published_at) : null,
    created_at: String(row.created_at ?? ""),
    updated_at: String(row.updated_at ?? ""),
    audience: (String(row.audience ?? "all") as NotificationAudience) || "all",
    send_push: Number(row.send_push ?? 0),
    push_sent: Number(row.push_sent ?? 0),
    push_failed: Number(row.push_failed ?? 0),
    delivery_status: (String(row.delivery_status ?? "not_requested") as NotificationDeliveryStatus) || "not_requested",
    delivered_at: row.delivered_at ? String(row.delivered_at) : null,
    created_by: String(row.created_by ?? ""),
  };
}

export async function listAllNotifications(): Promise<Notification[]> {
  await ensureInitialized();
  const db = getDb();
  const res = await db.execute(
    "SELECT * FROM notifications ORDER BY is_published DESC, COALESCE(published_at, created_at) DESC, id DESC"
  );
  return (res.rows as Record<string, unknown>[]).map(rowToNotification);
}

export async function createNotification(input: {
  title_ar: string;
  title_en: string;
  body_ar: string;
  body_en: string;
  type: NotificationType;
  is_published: boolean;
  audience?: NotificationAudience;
  send_push?: boolean;
  created_by?: string;
}): Promise<Notification> {
  await ensureInitialized();
  const db = getDb();
  const ts = now();
  const publishedAt = input.is_published ? ts : null;
  const deliveryStatus: NotificationDeliveryStatus = input.send_push ? "queued" : "not_requested";
  const res = await db.execute(
    `INSERT INTO notifications
       (title_ar, title_en, body_ar, body_en, type, is_published, published_at,
        audience, send_push, delivery_status, created_by, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      input.title_ar,
      input.title_en,
      input.body_ar,
      input.body_en,
      input.type,
      input.is_published ? 1 : 0,
      publishedAt,
      input.audience ?? "all",
      input.send_push ? 1 : 0,
      deliveryStatus,
      input.created_by ?? "",
      ts,
      ts,
    ]
  );
  const id = Number(res.lastInsertRowid);
  const all = await listAllNotifications();
  return all.find((n) => n.id === id)!;
}

/** Records the real outcome of the push attempt next to the stored row. */
export async function recordNotificationDelivery(
  id: number,
  result: { sent: number; failed: number }
): Promise<void> {
  await ensureInitialized();
  const db = getDb();
  const status: NotificationDeliveryStatus =
    result.sent > 0 && result.failed > 0
      ? "partial"
      : result.sent > 0
        ? "sent"
        : result.failed > 0
          ? "failed"
          : "no_subscribers";
  await db.execute(
    `UPDATE notifications
     SET push_sent = ?, push_failed = ?, delivery_status = ?, delivered_at = ?, updated_at = ?
     WHERE id = ?`,
    [result.sent, result.failed, status, result.sent > 0 ? now() : null, now(), id]
  );
}

export async function updateNotification(
  id: number,
  input: Partial<{
    title_ar: string;
    title_en: string;
    body_ar: string;
    body_en: string;
    type: NotificationType;
    is_published: boolean;
    audience: NotificationAudience;
  }>
): Promise<Notification | null> {
  await ensureInitialized();
  const db = getDb();
  const ts = now();
  const sets: string[] = ["updated_at = ?"];
  const args: Array<string | number | null> = [ts];
  if (input.title_ar !== undefined) {
    sets.push("title_ar = ?");
    args.push(input.title_ar);
  }
  if (input.title_en !== undefined) {
    sets.push("title_en = ?");
    args.push(input.title_en);
  }
  if (input.body_ar !== undefined) {
    sets.push("body_ar = ?");
    args.push(input.body_ar);
  }
  if (input.body_en !== undefined) {
    sets.push("body_en = ?");
    args.push(input.body_en);
  }
  if (input.type !== undefined) {
    sets.push("type = ?");
    args.push(input.type);
  }
  if (input.audience !== undefined) {
    sets.push("audience = ?");
    args.push(input.audience);
  }
  if (input.is_published !== undefined) {
    sets.push("is_published = ?");
    args.push(input.is_published ? 1 : 0);
    if (input.is_published) {
      // only set published_at if null
      const existing = await db.execute("SELECT published_at FROM notifications WHERE id = ?", [id]);
      const pa = (existing.rows[0] as Record<string, unknown> | undefined)?.published_at;
      if (!pa) {
        sets.push("published_at = ?");
        args.push(ts);
      }
    } else {
      sets.push("published_at = ?");
      args.push(null);
    }
  }
  args.push(id);
  await db.execute(`UPDATE notifications SET ${sets.join(", ")} WHERE id = ?`, args);
  const all = await listAllNotifications();
  return all.find((n) => n.id === id) ?? null;
}

export async function deleteNotification(id: number): Promise<void> {
  await ensureInitialized();
  const db = getDb();
  await db.execute("DELETE FROM user_notification_reads WHERE notification_id = ?", [id]);
  await db.execute("DELETE FROM notifications WHERE id = ?", [id]);
}

export function getReaderKey(opts: { userId?: number | null; anonId?: string | null }): string {
  if (opts.userId && opts.userId > 0) return `user:${opts.userId}`;
  if (opts.anonId && opts.anonId.trim()) return `anon:${opts.anonId.trim()}`;
  // fallback: generate a stable-ish key from nothing; better to pass anonId from client
  return "anon:guest";
}

export async function listPublishedNotifications(
  readerKey: string,
  lang: "ar" | "en",
  options: { signedIn?: boolean } = {}
): Promise<{ notifications: PublicNotification[]; unreadCount: number }> {
  await ensureInitialized();
  const db = getDb();
  const allowedAudience = options.signedIn ? ["all", "members"] : ["all", "guests"];
  const res = await db.execute(
    `SELECT n.id, n.title_ar, n.title_en, n.body_ar, n.body_en, n.type, n.created_at, n.published_at,
            (SELECT 1 FROM user_notification_reads r WHERE r.notification_id = n.id AND r.reader_key = ? LIMIT 1) AS read_flag
     FROM notifications n
     WHERE n.is_published = 1
       AND n.audience IN (${allowedAudience.map(() => "?").join(", ")})
     ORDER BY COALESCE(n.published_at, n.created_at) DESC, n.id DESC`,
    [readerKey, ...allowedAudience]
  );
  const notifications: PublicNotification[] = (res.rows as Record<string, unknown>[]).map((row) => {
    const read = Number(row.read_flag ?? 0) === 1;
    return {
      id: Number(row.id),
      title: lang === "ar" ? String(row.title_ar ?? "") : String(row.title_en ?? ""),
      body: lang === "ar" ? String(row.body_ar ?? "") : String(row.body_en ?? ""),
      type: String(row.type ?? "general") as NotificationType,
      created_at: String(row.created_at ?? ""),
      published_at: row.published_at ? String(row.published_at) : null,
      read,
    };
  });
  const unreadCount = notifications.filter((n) => !n.read).length;
  return { notifications, unreadCount };
}

export async function markAllNotificationsRead(readerKey: string): Promise<number> {
  await ensureInitialized();
  const db = getDb();
  // get unread
  const res = await db.execute(
    `SELECT n.id FROM notifications n
     WHERE n.is_published = 1
       AND NOT EXISTS (SELECT 1 FROM user_notification_reads r WHERE r.notification_id = n.id AND r.reader_key = ?)`,
    [readerKey]
  );
  const ids = (res.rows as Record<string, unknown>[]).map((r) => Number(r.id));
  if (ids.length === 0) return 0;
  const ts = now();
  const stmts = ids.map((id) => ({
    sql: "INSERT OR IGNORE INTO user_notification_reads (reader_key, notification_id, read_at) VALUES (?, ?, ?)",
    args: [readerKey, id, ts],
  }));
  await db.batch(stmts, "write");
  return ids.length;
}

export async function markNotificationRead(readerKey: string, notificationId: number): Promise<void> {
  await ensureInitialized();
  const db = getDb();
  const ts = now();
  await db.execute(
    "INSERT OR IGNORE INTO user_notification_reads (reader_key, notification_id, read_at) VALUES (?, ?, ?)",
    [readerKey, notificationId, ts]
  );
}
