import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requirePermission } from "@/lib/admin-auth";
import { listAllNotifications, createNotification } from "@/lib/notifications";
import { checkDurableRateLimit, getClientIp } from "@/lib/rate-limit";

const RATE_KEY_ADMIN_NOTIFICATIONS = "admin-notifications";

const NotificationSchema = z.object({
  title_ar: z.string().trim().min(1).max(160),
  title_en: z.string().trim().min(1).max(160),
  body_ar: z.string().trim().max(2000).optional().default(""),
  body_en: z.string().trim().max(2000).optional().default(""),
  type: z.enum(["new", "update", "warning", "general"]).default("general"),
  is_published: z.boolean().optional().default(false),
});

export async function GET(request: NextRequest) {
  const authError = await requirePermission(request, "announcements");
  if (authError) return authError;
  const items = await listAllNotifications();
  return NextResponse.json({ notifications: items });
}

export async function POST(request: NextRequest) {
  const authError = await requirePermission(request, "announcements");
  if (authError) return authError;
  const ip = getClientIp(request);
  if (!(await checkDurableRateLimit(`admin-notifications:post:${ip}`, 30, 60_000))) {
    return NextResponse.json({ error: "Too many requests. Try again shortly." }, { status: 429 });
  }
  const body = await request.json().catch(() => null);
  const parsed = NotificationSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid notification data", details: parsed.error.flatten() }, { status: 400 });
  }
  const created = await createNotification(parsed.data);
  return NextResponse.json({ notification: created }, { status: 201 });
}
