import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/user-auth";
import { getDb, ensureInitialized } from "@/lib/db";

export const dynamic = "force-dynamic";

function validEndpoint(e: unknown) {
  if (typeof e !== "string") return false;
  try {
    const u = new URL(e);
    return u.protocol === "https:";
  } catch {
    return false;
  }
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
    if (!sub?.endpoint || !sub?.keys?.p256dh || !sub?.keys?.auth) {
      return NextResponse.json({ error: "invalid" }, { status: 400 });
    }
    if (!validEndpoint(sub.endpoint)) return NextResponse.json({ error: "invalid" }, { status: 400 });
    await ensureInitialized();
    const db = getDb();
    const ua = req.headers.get("user-agent") || "";
    await db.execute(
      `INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth, user_agent, updated_at) VALUES (?,?,?,?,?,datetime('now'))
       ON CONFLICT(endpoint) DO UPDATE SET user_id=excluded.user_id, p256dh=excluded.p256dh, auth=excluded.auth, user_agent=excluded.user_agent, enabled=1, updated_at=datetime('now')`,
      [userId, sub.endpoint, sub.keys.p256dh, sub.keys.auth, ua]
    );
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
