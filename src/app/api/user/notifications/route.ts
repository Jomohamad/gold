import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/user-auth";
import { listUserNotifications, markUserNotificationRead, markAllUserNotificationsRead } from "@/lib/user-notifications";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const langParam = new URL(req.url).searchParams.get("lang");
    const lang = langParam === "en" ? "en" : langParam === "ar" ? "ar" : undefined;
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ items: [], unread: 0 });
    const res = await listUserNotifications(user.id, 50, lang);
    return NextResponse.json(res);
  } catch {
    return NextResponse.json({ items: [], unread: 0 });
  }
}

interface NotificationPatchPayload {
  all?: boolean;
  id?: number;
}

export async function PATCH(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    const body = ((await req.json().catch(() => ({}))) as NotificationPatchPayload) || {};
    if (body.all) {
      const n = await markAllUserNotificationsRead(user.id);
      return NextResponse.json({ ok: true, updated: n });
    }
    if (typeof body.id === "number") {
      await markUserNotificationRead(user.id, body.id);
      return NextResponse.json({ ok: true });
    }
    return NextResponse.json({ ok: false }, { status: 400 });
  } catch {
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
