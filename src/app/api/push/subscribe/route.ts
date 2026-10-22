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

export async function POST(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    const body = await req.json();
    const sub = (body as any)?.subscription;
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
      [user.id, sub.endpoint, sub.keys.p256dh, sub.keys.auth, ua]
    );
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    const body = await req.json().catch(() => ({}));
    const endpoint = (body as any)?.endpoint;
    if (typeof endpoint === "string") {
      await ensureInitialized();
      const db = getDb();
      await db.execute("DELETE FROM push_subscriptions WHERE endpoint = ? AND user_id = ?", [endpoint, user.id]);
    }
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
