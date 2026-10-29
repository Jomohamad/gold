import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/user-auth";
import { getUserPreferences, updateUserPreferences } from "@/lib/user-preferences";
import { checkDurableRateLimit, getClientIp } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const PreferencesSchema = z
  .object({
    language: z.enum(["ar", "en", ""]).optional(),
    theme: z.enum(["light", "dark", ""]).optional(),
    notification_push: z.boolean().optional(),
    notification_in_app: z.boolean().optional(),
    notification_price_alerts: z.boolean().optional(),
    privacy_show_activity: z.boolean().optional(),
    privacy_show_profile: z.boolean().optional(),
  })
  .strict();

export async function GET() {
  const auth = await requireUser();
  if (auth instanceof NextResponse) return auth;
  const preferences = await getUserPreferences(auth.user.id);
  return NextResponse.json({ preferences });
}

export async function PATCH(request: NextRequest) {
  const auth = await requireUser();
  if (auth instanceof NextResponse) return auth;

  const ip = getClientIp(request);
  if (
    !(await checkDurableRateLimit(`user-preferences:${auth.user.id}`, 60, 60_000)) ||
    !(await checkDurableRateLimit(`user-preferences-ip:${ip}`, 120, 60_000))
  ) {
    return NextResponse.json({ error: "Too many requests. Try again shortly." }, { status: 429 });
  }

  const body = await request.json().catch(() => null);
  const parsed = PreferencesSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid preferences", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const preferences = await updateUserPreferences(auth.user.id, parsed.data);
  return NextResponse.json({ preferences });
}
