import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requirePermission } from "@/lib/admin-auth";
import { listAllNotifications, createNotification, recordNotificationDelivery } from "@/lib/notifications";
import { broadcastPushNotification } from "@/lib/push";
import { checkDurableRateLimit, getClientIp } from "@/lib/rate-limit";

const RATE_KEY_ADMIN_NOTIFICATIONS = "admin-notifications";

const NotificationSchema = z.object({
  title_ar: z.string().trim().min(1).max(160),
  title_en: z.string().trim().min(1).max(160),
  body_ar: z.string().trim().max(2000).optional().default(""),
  body_en: z.string().trim().max(2000).optional().default(""),
  type: z.enum(["new", "update", "warning", "general"]).default("general"),
  is_published: z.boolean().optional().default(false),
  audience: z.enum(["all", "members", "guests"]).default("all"),
  send_push: z.boolean().optional().default(false),
});

export async function GET(request: NextRequest) {
  const authError = await requirePermission(request, "announcements:write");
  if (authError) return authError;
  const items = await listAllNotifications();
  return NextResponse.json({ notifications: items });
}

export async function POST(request: NextRequest) {
  const authError = await requirePermission(request, "announcements:write");
  if (authError) return authError;
  const ip = getClientIp(request);
  if (!(await checkDurableRateLimit(`${RATE_KEY_ADMIN_NOTIFICATIONS}:post:${ip}`, 30, 60_000))) {
    return NextResponse.json({ error: "Too many requests. Try again shortly." }, { status: 429 });
  }
  const body = await request.json().catch(() => null);
  const parsed = NotificationSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid notification data", details: parsed.error.flatten() }, { status: 400 });
  }

  const created = await createNotification({
    ...parsed.data,
    created_by: "admin",
  });

  // A stored row is not a delivered push. Only attempt a push when the admin
  // asked for one, and record the real sent/failed counts next to the row.
  if (parsed.data.send_push && parsed.data.is_published) {
    const audience =
      parsed.data.audience === "members"
        ? "authenticated"
        : parsed.data.audience === "guests"
          ? "guests"
          : "all";
    const result = await broadcastPushNotification(
      {
        title: parsed.data.title_ar,
        body: parsed.data.body_ar || parsed.data.title_ar,
        url: "/",
        tag: `admin-notification-${created.id}`,
      },
      audience
    );
    await recordNotificationDelivery(created.id, result);
  }

  const items = await listAllNotifications();
  const notification = items.find((n) => n.id === created.id) ?? created;
  return NextResponse.json({ notification }, { status: 201 });
}

