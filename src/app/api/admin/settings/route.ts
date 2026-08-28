import { NextRequest, NextResponse } from "next/server";
import { authCheck, ensureDbInit } from "@/lib/admin-auth";
import { getDb, expireTransientSettings } from "@/lib/db";

async function readSettings(db: ReturnType<typeof getDb>): Promise<Record<string, string>> {
  const result = await db.execute("SELECT * FROM settings");
  const settings: Record<string, string> = {};
  result.rows.forEach((row: Record<string, unknown>) => {
    settings[row.key as string] = row.value as string;
  });
  return settings;
}

export async function GET(request: NextRequest) {
  const authError = await authCheck(request);
  if (authError) return authError;

  try {
    await ensureDbInit();
    const db = getDb();

    await expireTransientSettings(db);

    const settings = await readSettings(db);

    return NextResponse.json(settings);
  } catch (error) {
    console.error("admin settings GET error:", error);
    return NextResponse.json({ error: (error as Error).message }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const authError = await authCheck(request);
  if (authError) return authError;

  try {
    await ensureDbInit();
    const db = getDb();

    const { settings } = await request.json();

    if (!settings || typeof settings !== "object") {
      return NextResponse.json({ error: "Settings object required" }, { status: 400 });
    }

    const current = await readSettings(db);

    const maintenanceOn = String(settings.maintenance_mode ?? "") === "1";
    settings.maintenance_started_at = maintenanceOn
      ? (settings.maintenance_started_at || current.maintenance_started_at || new Date().toISOString())
      : "";

    const tickerHidden = String(settings.ticker_temporarily_hidden ?? "") === "1";
    settings.ticker_temporarily_hidden_started_at = tickerHidden
      ? (settings.ticker_temporarily_hidden_started_at || current.ticker_temporarily_hidden_started_at || new Date().toISOString())
      : "";

    for (const [key, value] of Object.entries(settings)) {
      await db.execute(
        "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        [key, String(value)]
      );
    }

    return NextResponse.json({ message: "Settings updated" });
  } catch (error) {
    console.error("admin settings POST error:", error);
    return NextResponse.json({ error: (error as Error).message }, { status: 500 });
  }
}
