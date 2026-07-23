import { NextRequest, NextResponse } from "next/server";
import { authCheck, ensureDbInit } from "@/lib/admin-auth";
import { getDb } from "@/lib/db";

export async function GET(request: NextRequest) {
  const authError = await authCheck(request);
  if (authError) return authError;

  try {
    await ensureDbInit();
    const db = getDb();

    const result = await db.execute("SELECT * FROM translations ORDER BY key ASC");
    return NextResponse.json({ translations: result.rows });
  } catch (error) {
    console.error("admin translations GET error:", error);
    return NextResponse.json({ error: (error as Error).message }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const authError = await authCheck(request);
  if (authError) return authError;

  try {
    await ensureDbInit();
    const db = getDb();

    const { key, value_ar, value_en } = await request.json();

    if (!key || !value_ar || !value_en) {
      return NextResponse.json({ error: "key, value_ar, value_en required" }, { status: 400 });
    }

    await db.execute(
      "INSERT OR REPLACE INTO translations (key, value_ar, value_en) VALUES (?, ?, ?)",
      [key, value_ar, value_en]
    );

    return NextResponse.json({ message: "Translation saved" }, { status: 201 });
  } catch (error) {
    console.error("admin translations POST error:", error);
    return NextResponse.json({ error: (error as Error).message }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  const authError = await authCheck(request);
  if (authError) return authError;

  try {
    await ensureDbInit();
    const db = getDb();

    const { key, value_ar, value_en } = await request.json();

    if (!key) {
      return NextResponse.json({ error: "key required" }, { status: 400 });
    }

    await db.execute(
      "UPDATE translations SET value_ar = ?, value_en = ? WHERE key = ?",
      [value_ar, value_en, key]
    );

    return NextResponse.json({ message: "Translation updated" });
  } catch (error) {
    console.error("admin translations PUT error:", error);
    return NextResponse.json({ error: (error as Error).message }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  const authError = await authCheck(request);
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
    return NextResponse.json({ error: (error as Error).message }, { status: 500 });
  }
}
