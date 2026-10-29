// @ts-expect-error web-push ships no type declarations; its API is used below.
import webpush from 'web-push';
import { getDb, ensureInitialized } from './db';

let configured = false;

export function ensureVapid() {
  if (configured) return true;
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || process.env.VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  const subj = process.env.VAPID_SUBJECT || 'mailto:admin@egoldlive.com';
  if (!pub || !priv) return false;
  try {
    webpush.setVapidDetails(subj, pub, priv);
    configured = true;
    return true;
  } catch {
    return false;
  }
}

export async function sendPushToUser(userId: number, payload: { title: string; body: string; url?: string; tag?: string }) {
  if (!ensureVapid()) return { sent: 0, failed: 0 };
  await ensureInitialized();
  const db = getDb();
  const res = await db.execute(
    'SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = ? AND enabled = 1',
    [userId]
  );
  let sent = 0;
  let failed = 0;
  const rows = (res.rows as Array<Record<string, unknown>>) || [];
  for (const r of rows) {
    const sub = {
      endpoint: String(r.endpoint),
      keys: { p256dh: String(r.p256dh), auth: String(r.auth) },
    };
    try {
      await webpush.sendNotification(
        sub,
        JSON.stringify({ title: payload.title, body: payload.body, url: payload.url || '/', tag: payload.tag || 'egoldlive' })
      );
      sent++;
      await db.execute("UPDATE push_subscriptions SET last_sent_at = datetime('now') WHERE id = ?", [Number(r.id)]);
    } catch (e: unknown) {
      failed++;
      const status = (e as { statusCode?: number })?.statusCode;
      if (status === 410 || status === 404) {
        try {
          await db.execute('DELETE FROM push_subscriptions WHERE id = ?', [Number(r.id)]);
        } catch {}
      }
      try {
        await db.execute("UPDATE push_subscriptions SET last_error_at = datetime('now') WHERE id = ?", [Number(r.id)]);
      } catch {}
    }
  }
  return { sent, failed };
}

export async function broadcastPushNotification(
  payload: { title: string; body: string; url?: string; tag?: string },
  audience: "all" | "authenticated" | "guests" = "all"
) {
  if (!ensureVapid()) return { sent: 0, failed: 0 };
  await ensureInitialized();
  const db = getDb();

  let query = 'SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE enabled = 1';
  if (audience === "authenticated") {
    query += ' AND user_id > 0';
  } else if (audience === "guests") {
    query += ' AND user_id = 0';
  }

  const res = await db.execute(query);
  let sent = 0;
  let failed = 0;
  const rows = (res.rows as Array<Record<string, unknown>>) || [];
  for (const r of rows) {
    const sub = {
      endpoint: String(r.endpoint),
      keys: { p256dh: String(r.p256dh), auth: String(r.auth) },
    };
    try {
      await webpush.sendNotification(
        sub,
        JSON.stringify({ title: payload.title, body: payload.body, url: payload.url || '/', tag: payload.tag || 'egoldlive' })
      );
      sent++;
      await db.execute("UPDATE push_subscriptions SET last_sent_at = datetime('now') WHERE id = ?", [Number(r.id)]);
    } catch (e: unknown) {
      failed++;
      const status = (e as { statusCode?: number })?.statusCode;
      if (status === 410 || status === 404) {
        try {
          await db.execute('DELETE FROM push_subscriptions WHERE id = ?', [Number(r.id)]);
        } catch {}
      }
      try {
        await db.execute("UPDATE push_subscriptions SET last_error_at = datetime('now') WHERE id = ?", [Number(r.id)]);
      } catch {}
    }
  }
  return { sent, failed };
}

