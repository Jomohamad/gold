import { NextResponse } from "next/server";
import { z } from "zod";
import {
  listPublishedNotifications,
  markNotificationRead,
  markAllNotificationsRead,
  getReaderKey,
} from "@/lib/notifications";
import { getCurrentUser } from "@/lib/user-auth";

export const dynamic = "force-dynamic";

const ReaderSchema = z.object({
  lang: z.enum(["ar", "en"]).optional().default("ar"),
  anonId: z.string().trim().max(64).optional().nullable(),
});

async function readerContext(anonId: string | null | undefined, lang: "ar" | "en") {
  const user = await getCurrentUser();
  const readerKey = getReaderKey({ userId: user?.id ?? null, anonId: anonId || null });
  return { user, readerKey, lang };
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const lang = (url.searchParams.get("lang") === "en" ? "en" : "ar") as "ar" | "en";
  const anonId = url.searchParams.get("anonId");
  const { user, readerKey } = await readerContext(anonId, lang);
  const data = await listPublishedNotifications(readerKey, lang, { signedIn: Boolean(user) });
  return NextResponse.json({ ...data, signedIn: Boolean(user) });
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const parsed = ReaderSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
  const { readerKey } = await readerContext(parsed.data.anonId, parsed.data.lang);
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
