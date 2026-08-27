import { NextRequest, NextResponse } from "next/server";
import { authCheck, ensureDbInit } from "@/lib/admin-auth";
import { getDb, normalizeBlockFields } from "@/lib/db";

export async function GET(request: NextRequest) {
  const authError = await authCheck(request);
  if (authError) return authError;

  try {
    await ensureDbInit();
    const db = getDb();

    const result = await db.execute("SELECT * FROM announcements ORDER BY priority DESC, created_at DESC");
    return NextResponse.json({ announcements: result.rows });
  } catch (error) {
    console.error("admin announcements GET error:", error);
    return NextResponse.json({ error: (error as Error).message }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const authError = await authCheck(request);
  if (authError) return authError;

  try {
    await ensureDbInit();
    const db = getDb();

    const { title_ar, title_en, content_ar, content_en, image_url, is_active, priority, start_date, end_date, block_mode, block_start, block_end } =
      await request.json();

    if (!title_ar || !title_en) {
      return NextResponse.json({ error: "title_ar and title_en required" }, { status: 400 });
    }

    const bf = normalizeBlockFields({ block_mode, block_start, block_end });

    const result = await db.execute(
      "INSERT INTO announcements (title_ar, title_en, content_ar, content_en, image_url, is_active, priority, start_date, end_date, block_mode, block_start, block_end) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      [
        title_ar,
        title_en,
        content_ar || "",
        content_en || "",
        typeof image_url === "string" ? image_url : "",
        is_active !== undefined ? is_active : 1,
        priority || 0,
        typeof start_date === "string" && start_date ? start_date : null,
        typeof end_date === "string" && end_date ? end_date : null,
        bf.block_mode,
        bf.block_start,
        bf.block_end,
      ]
    );

    return NextResponse.json({ id: Number(result.lastInsertRowid), message: "Announcement added" }, { status: 201 });
  } catch (error) {
    console.error("admin announcements POST error:", error);
    return NextResponse.json({ error: (error as Error).message }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  const authError = await authCheck(request);
  if (authError) return authError;

  try {
    await ensureDbInit();
    const db = getDb();

    const { id, title_ar, title_en, content_ar, content_en, image_url, is_active, priority, start_date, end_date, block_mode, block_start, block_end } =
      await request.json();

    if (!id) {
      return NextResponse.json({ error: "id required" }, { status: 400 });
    }

    const bf = normalizeBlockFields({ block_mode, block_start, block_end });

    await db.execute(
      "UPDATE announcements SET title_ar = ?, title_en = ?, content_ar = ?, content_en = ?, image_url = ?, is_active = ?, priority = ?, start_date = ?, end_date = ?, block_mode = ?, block_start = ?, block_end = ? WHERE id = ?",
      [
        title_ar,
        title_en,
        content_ar || "",
        content_en || "",
        typeof image_url === "string" ? image_url : "",
        is_active,
        priority || 0,
        typeof start_date === "string" && start_date ? start_date : null,
        typeof end_date === "string" && end_date ? end_date : null,
        bf.block_mode,
        bf.block_start,
        bf.block_end,
        id,
      ]
    );

    return NextResponse.json({ message: "Announcement updated" });
  } catch (error) {
    console.error("admin announcements PUT error:", error);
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
    const id = searchParams.get("id");

    if (!id) {
      return NextResponse.json({ error: "id required" }, { status: 400 });
    }

    await db.execute("DELETE FROM announcements WHERE id = ?", [id]);
    return NextResponse.json({ message: "Announcement deleted" });
  } catch (error) {
    console.error("admin announcements DELETE error:", error);
    return NextResponse.json({ error: (error as Error).message }, { status: 500 });
  }
}
