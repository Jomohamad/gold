import { NextRequest, NextResponse } from "next/server";
import { authCheck, ensureDbInit } from "@/lib/admin-auth";
import { getDb } from "@/lib/db";

export async function GET(request: NextRequest) {
  const authError = await authCheck(request);
  if (authError) return authError;

  try {
    await ensureDbInit();
    const db = getDb();

    const result = await db.execute("SELECT * FROM settings");
    const settings: Record<string, string> = {};
    result.rows.forEach((row: Record<string, unknown>) => {
      settings[row.key as string] = row.value as string;
    });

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
