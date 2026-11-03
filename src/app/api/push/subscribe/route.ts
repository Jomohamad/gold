import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/user-auth";
import { getDb, ensureInitialized } from "@/lib/db";

export const dynamic = "force-dynamic";

const MAX_ENDPOINT_LENGTH = 2048;
const MAX_KEY_LENGTH = 512;

function validEndpoint(e: unknown): e is string {
  if (typeof e !== "string" || e.length === 0 || e.length > MAX_ENDPOINT_LENGTH) return false;
  try {
    const u = new URL(e);
    return u.protocol === "https:";
  } catch {
    return false;
  }
}

function validKey(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= MAX_KEY_LENGTH;
}

interface PushSubscriptionPayload {
  subscription?: {
    endpoint?: string;
    keys?: {
      p256dh?: string;
      auth?: string;
    };
  };
}

interface PushDeletePayload {
  endpoint?: string;
}

export async function POST(req: Request) {
  try {
    const user = await getCurrentUser();
    const userId = user?.id ?? 0;
    const body = (await req.json()) as PushSubscriptionPayload | null;
    const sub = body?.subscription;
    if (
      !validEndpoint(sub?.endpoint) ||
      !validKey(sub?.keys?.p256dh) ||
      !validKey(sub?.keys?.auth)
    ) {
      return NextResponse.json({ error: "invalid" }, { status: 400 });
    }
    await ensureInitialized();
    const db = getDb();
    const ua = (req.headers.get("user-agent") || "").slice(0, 512);

    // Endpoints are unique. Never let one account silently take over a
    // subscription that belongs to another account: the browser that created
    // the endpoint is the only party that can legitimately refresh its keys.
    const existing = await db.execute(
      "SELECT user_id FROM push_subscriptions WHERE endpoint = ?",
      [sub.endpoint]
    );
    const ownerId = existing.rows[0]
      ? Number((existing.rows[0] as Record<string, unknown>).user_id ?? 0)
      : null;

    if (ownerId !== null && ownerId !== 0 && userId !== 0 && ownerId !== userId) {
      return NextResponse.json(
        { error: "This device is already registered to another account." },
        { status: 409 }
      );
    }

    if (ownerId !== null && ownerId !== 0 && userId === 0) {
      // An anonymous visitor must not rewrite (or clear) a member's keys. The
      // existing subscription stays valid for the same browser.
      return NextResponse.json({ ok: true });
    }

    if (ownerId === null) {
      await db.execute(
        `INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth, user_agent, updated_at)
         VALUES (?,?,?,?,?,datetime('now'))`,
        [userId, sub.endpoint, sub.keys.p256dh, sub.keys.auth, ua]
      );
    } else {
      // Same account, or upgrading an anonymous subscription to the member who
      // just signed in on this browser.
      await db.execute(
        `UPDATE push_subscriptions
         SET user_id = ?, p256dh = ?, auth = ?, user_agent = ?, enabled = 1, updated_at = datetime('now')
         WHERE endpoint = ?`,
        [userId, sub.keys.p256dh, sub.keys.auth, ua, sub.endpoint]
      );
    }
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    const user = await getCurrentUser();
    const userId = user?.id ?? 0;
    const body = ((await req.json().catch(() => ({}))) as PushDeletePayload) || {};
    const endpoint = body.endpoint;
    if (typeof endpoint === "string") {
      await ensureInitialized();
      const db = getDb();
      await db.execute("DELETE FROM push_subscriptions WHERE endpoint = ? AND (user_id = ? OR user_id = 0)", [endpoint, userId]);
    }
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
