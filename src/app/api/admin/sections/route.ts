import { NextRequest, NextResponse } from "next/server";
import { requirePermission, ensureDbInit } from "@/lib/admin-auth";
import { getDb, normalizeBlockFields } from "@/lib/db";

export async function GET(request: NextRequest) {
  const authError = await requirePermission(request, "sections:write");
  if (authError) return authError;

  try {
    await ensureDbInit();
    const db = getDb();

    const result = await db.execute("SELECT * FROM sections ORDER BY sort_order ASC");
    return NextResponse.json({ sections: result.rows });
  } catch (error) {
    console.error("admin sections GET error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const authError = await requirePermission(request, "sections:write");
  if (authError) return authError;

  try {
    await ensureDbInit();
    const db = getDb();

    const { key, title_ar, title_en, content_ar, content_en, is_active, sort_order, block_mode, block_start, block_end } = await request.json();

    if (!key || !title_ar || !title_en) {
      return NextResponse.json({ error: "key, title_ar, title_en required" }, { status: 400 });
    }

    const bf = normalizeBlockFields({ block_mode, block_start, block_end });

    const result = await db.execute(
      "INSERT INTO sections (key, title_ar, title_en, content_ar, content_en, is_active, sort_order, block_mode, block_start, block_end) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      [key, title_ar, title_en, content_ar || "", content_en || "", is_active !== undefined ? is_active : 1, sort_order || 0, bf.block_mode, bf.block_start, bf.block_end]
    );

    return NextResponse.json({ id: Number(result.lastInsertRowid), message: "Section added" }, { status: 201 });
  } catch (error) {
    console.error("admin sections POST error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  const authError = await requirePermission(request, "sections:write");
  if (authError) return authError;

  try {
    await ensureDbInit();
    const db = getDb();

    const { id, key, title_ar, title_en, content_ar, content_en, is_active, sort_order, block_mode, block_start, block_end } = await request.json();

    if (!id) {
      return NextResponse.json({ error: "id required" }, { status: 400 });
    }

    const bf = normalizeBlockFields({ block_mode, block_start, block_end });

    await db.execute(
      "UPDATE sections SET key = ?, title_ar = ?, title_en = ?, content_ar = ?, content_en = ?, is_active = ?, sort_order = ?, block_mode = ?, block_start = ?, block_end = ? WHERE id = ?",
      [key, title_ar, title_en, content_ar || "", content_en || "", is_active, sort_order || 0, bf.block_mode, bf.block_start, bf.block_end, id]
    );

    return NextResponse.json({ message: "Section updated" });
  } catch (error) {
    console.error("admin sections PUT error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  const authError = await requirePermission(request, "sections:write");
  if (authError) return authError;

  try {
    await ensureDbInit();
    const db = getDb();

    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");

    if (!id) {
      return NextResponse.json({ error: "id required" }, { status: 400 });
    }

    await db.execute("DELETE FROM sections WHERE id = ?", [id]);
    return NextResponse.json({ message: "Section deleted" });
  } catch (error) {
    console.error("admin sections DELETE error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}