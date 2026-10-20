import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requirePermission } from "@/lib/admin-auth";
import { updateNotification, deleteNotification } from "@/lib/notifications";
import { checkDurableRateLimit, getClientIp } from "@/lib/rate-limit";

const UpdateSchema = z.object({
  title_ar: z.string().trim().min(1).max(160).optional(),
  title_en: z.string().trim().min(1).max(160).optional(),
  body_ar: z.string().trim().max(2000).optional(),
  body_en: z.string().trim().max(2000).optional(),
  type: z.enum(["new", "update", "warning", "general"]).optional(),
  is_published: z.boolean().optional(),
});

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authError = await requirePermission(request, "announcements");
  if (authError) return authError;
  const ip = getClientIp(request);
  if (!(await checkDurableRateLimit(`admin-notifications:patch:${ip}`, 60, 60_000))) {
    return NextResponse.json({ error: "Too many requests. Try again shortly." }, { status: 429 });
  }
  const { id } = await params;
  const nid = Number(id);
  if (!Number.isInteger(nid) || nid <= 0) {
    return NextResponse.json({ error: "Invalid id" }, { status: 400 });
  }
  const body = await request.json().catch(() => null);
  const parsed = UpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid notification data", details: parsed.error.flatten() }, { status: 400 });
  }
  const updated = await updateNotification(nid, parsed.data);
  if (!updated) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ notification: updated });
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authError = await requirePermission(request, "announcements");
  if (authError) return authError;
  const ip = getClientIp(request);
  if (!(await checkDurableRateLimit(`admin-notifications:del:${ip}`, 60, 60_000))) {
    return NextResponse.json({ error: "Too many requests. Try again shortly." }, { status: 429 });
  }
  const { id } = await params;
  const nid = Number(id);
  if (!Number.isInteger(nid) || nid <= 0) {
    return NextResponse.json({ error: "Invalid id" }, { status: 400 });
  }
  await deleteNotification(nid);
  return NextResponse.json({ success: true });
}
