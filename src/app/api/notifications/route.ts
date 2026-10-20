import { NextResponse } from "next/server";
import { z } from "zod";
import {
  listPublishedNotifications,
  markNotificationRead,
  markAllNotificationsRead,
  getReaderKey,
} from "@/lib/notifications";

const ReaderSchema = z.object({
  lang: z.enum(["ar", "en"]).optional().default("ar"),
  anonId: z.string().trim().max(64).optional().nullable(),
});

export async function GET(req: Request) {
  const url = new URL(req.url);
  const lang = (url.searchParams.get("lang") === "en" ? "en" : "ar") as "ar" | "en";
  const anonId = url.searchParams.get("anonId");
  const readerKey = getReaderKey({ userId: null, anonId: anonId || null });
  const data = await listPublishedNotifications(readerKey, lang);
  return NextResponse.json(data);
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const parsed = ReaderSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
  const readerKey = getReaderKey({ userId: null, anonId: parsed.data.anonId });
  const action = (body as { action?: string })?.action;
  if (action === "readAll") {
    const count = await markAllNotificationsRead(readerKey);
    return NextResponse.json({ ok: true, count });
  }
  const notificationId = Number((body as { notificationId?: number })?.notificationId);
  if (Number.isInteger(notificationId) && notificationId > 0) {
    await markNotificationRead(readerKey, notificationId);
    return NextResponse.json({ ok: true });
  }
  return NextResponse.json({ error: "Invalid action" }, { status: 400 });
}
