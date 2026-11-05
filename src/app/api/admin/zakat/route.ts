import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { authenticate, ensureDbInit, requirePermission } from "@/lib/admin-auth";
import { getDb, setSetting } from "@/lib/db";
import { checkDurableRateLimit, getClientIp } from "@/lib/rate-limit";
import {
  loadZakatConfig,
  ZAKAT_DEFAULT_NISAB_GRAMS,
  ZAKAT_DEFAULT_RATE_PERCENT,
} from "@/lib/zakat";

export const dynamic = "force-dynamic";

const ConfigSchema = z.object({
  nisab_grams: z.coerce.number().min(1).max(10_000),
  rate_percent: z.coerce.number().min(0.1).max(100),
  note: z.string().trim().max(500).default(""),
});

export async function GET(request: NextRequest) {
  const authError = await requirePermission(request, "settings:read");
  if (authError) return authError;

  try {
    await ensureDbInit();
    const db = getDb();
    const [config, history] = await Promise.all([
      loadZakatConfig(),
      db.execute(
        "SELECT * FROM zakat_nisab_history ORDER BY created_at DESC, id DESC LIMIT 50"
      ),
    ]);
    return NextResponse.json({
      config,
      defaults: {
        nisab_grams: ZAKAT_DEFAULT_NISAB_GRAMS,
        rate_percent: ZAKAT_DEFAULT_RATE_PERCENT,
      },
      history: history.rows,
    });
  } catch (error) {
    console.error("admin zakat GET error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  const session = await authenticate(request);
  if (session instanceof NextResponse) return session;
  const authError = await requirePermission(request, "settings:write");
  if (authError) return authError;

  const ip = getClientIp(request) || "unknown";
  if (!(await checkDurableRateLimit(`admin-zakat:put:${ip}`, 20, 60_000))) {
    return NextResponse.json({ error: "Too many requests. Try again shortly." }, { status: 429 });
  }

  const body = await request.json().catch(() => null);
  const parsed = ConfigSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid Zakat configuration" },
      { status: 400 }
    );
  }

  try {
    await ensureDbInit();
    const db = getDb();
    const now = new Date().toISOString();
    const nisab = Math.round(parsed.data.nisab_grams * 10_000) / 10_000;
    const rate = Math.round(parsed.data.rate_percent * 10_000) / 10_000;

    await setSetting("zakat_nisab_grams", String(nisab));
    await setSetting("zakat_rate_percent", String(rate));
    await setSetting("zakat_config_updated_at", now);
    await setSetting("zakat_config_updated_by", session.email);
    await db.execute(
      `INSERT INTO zakat_nisab_history (nisab_grams, rate_percent, changed_by, note, created_at)
       VALUES (?, ?, ?, ?, ?)`,
      [nisab, rate, session.email, parsed.data.note, now]
    );

    return NextResponse.json({
      success: true,
      config: await loadZakatConfig(),
    });
  } catch (error) {
    console.error("admin zakat PUT error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
