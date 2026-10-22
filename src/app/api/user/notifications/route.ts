import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/user-auth";
import { listUserNotifications, markUserNotificationRead, markAllUserNotificationsRead } from "@/lib/user-notifications";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ items: [], unread: 0 });
    const res = await listUserNotifications(user.id);
    return NextResponse.json(res);
  } catch (e) {
    return NextResponse.json({ items: [], unread: 0 });
  }
}

export async function PATCH(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    const body = await req.json().catch(() => ({}));
    if ((body as any)?.all) {
      const n = await markAllUserNotificationsRead(user.id);
      return NextResponse.json({ ok: true, updated: n });
    }
    if (typeof (body as any)?.id === "number") {
      await markUserNotificationRead(user.id, (body as any).id);
      return NextResponse.json({ ok: true });
    }
    return NextResponse.json({ ok: false }, { status: 400 });
  } catch (e) {
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
