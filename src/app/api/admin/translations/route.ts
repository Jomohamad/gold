import { NextRequest, NextResponse } from "next/server";
import { requirePermission, ensureDbInit } from "@/lib/admin-auth";
import { getDb } from "@/lib/db";

export async function GET(request: NextRequest) {
  const authError = await requirePermission(request, "translations:write");
  if (authError) return authError;

  try {
    await ensureDbInit();
    const db = getDb();

    const result = await db.execute(
      "SELECT key, MAX(CASE WHEN lang = 'ar' THEN value END) AS value_ar, MAX(CASE WHEN lang = 'en' THEN value END) AS value_en FROM translations GROUP BY key ORDER BY key ASC"
    );
    return NextResponse.json({ translations: result.rows });
  } catch (error) {
    console.error("admin translations GET error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const authError = await requirePermission(request, "translations:write");
  if (authError) return authError;

  try {
    await ensureDbInit();
    const db = getDb();

    const { key, value_ar, value_en } = await request.json();

    if (!key || !value_ar || !value_en) {
      return NextResponse.json({ error: "key, value_ar, value_en required" }, { status: 400 });
    }

    await db.batch([
      { sql: "INSERT OR REPLACE INTO translations (key, lang, value) VALUES (?, 'ar', ?)", args: [key, String(value_ar)] },
      { sql: "INSERT OR REPLACE INTO translations (key, lang, value) VALUES (?, 'en', ?)", args: [key, String(value_en)] },
    ], "write");

    return NextResponse.json({ message: "Translation saved" }, { status: 201 });
  } catch (error) {
    console.error("admin translations POST error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  const authError = await requirePermission(request, "translations:write");
  if (authError) return authError;

  try {
    await ensureDbInit();
    const db = getDb();

    const { key, originalKey, value_ar, value_en } = await request.json();
    const targetKey = typeof originalKey === "string" && originalKey ? originalKey : key;

    if (!targetKey || !key) {
      return NextResponse.json({ error: "key required" }, { status: 400 });
    }

    if (targetKey !== key) {
      await db.execute("DELETE FROM translations WHERE key = ?", [targetKey]);
    }

    if (value_ar !== undefined && value_ar !== null && value_ar !== "") {
      await db.execute("INSERT OR REPLACE INTO translations (key, lang, value) VALUES (?, 'ar', ?)", [key, String(value_ar)]);
    }
    if (value_en !== undefined && value_en !== null && value_en !== "") {
      await db.execute("INSERT OR REPLACE INTO translations (key, lang, value) VALUES (?, 'en', ?)", [key, String(value_en)]);
    }

    return NextResponse.json({ message: "Translation updated" });
  } catch (error) {
    console.error("admin translations PUT error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  const authError = await requirePermission(request, "translations:write");
  if (authError) return authError;

  try {
    await ensureDbInit();
    const db = getDb();

    const { searchParams } = new URL(request.url);
    const key = searchParams.get("key");

    if (!key) {
      return NextResponse.json({ error: "key required" }, { status: 400 });
    }

    await db.execute("DELETE FROM translations WHERE key = ?", [key]);
    return NextResponse.json({ message: "Translation deleted" });
  } catch (error) {
    console.error("admin translations DELETE error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}