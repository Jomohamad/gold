import { NextRequest, NextResponse } from "next/server";
import { requirePermission, ensureDbInit } from "@/lib/admin-auth";
import { getDb } from "@/lib/db";
import { sanitizeUrl } from "@/lib/news-content";

export async function GET(request: NextRequest) {
  const authError = await requirePermission(request, "stores:write");
  if (authError) return authError;

  try {
    await ensureDbInit();
    const db = getDb();

    const result = await db.execute(
      "SELECT s.*, (SELECT COUNT(*) FROM store_products p WHERE p.store_id = s.id) as product_count FROM stores s ORDER BY s.sort_order ASC, s.name_en ASC"
    );

    return NextResponse.json({ stores: result.rows });
  } catch (error) {
    console.error("admin stores GET error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const authError = await requirePermission(request, "stores:write");
  if (authError) return authError;

  try {
    await ensureDbInit();
    const db = getDb();

    const { name_ar, name_en, image_url, description_ar, description_en, is_active } =
      await request.json();

    if (!name_ar.trim() && !name_en.trim()) {
      return NextResponse.json({ error: "Store name required" }, { status: 400 });
    }

    const orderResult = await db.execute(
      "SELECT COALESCE(MAX(sort_order), 0) + 1 AS next_order FROM stores"
    );
    const nextOrder = Number(orderResult.rows[0]?.next_order ?? 1);

    const result = await db.execute(
      "INSERT INTO stores (name_ar, name_en, image_url, description_ar, description_en, is_active, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
      [
        name_ar ?? "",
        name_en ?? "",
        sanitizeUrl(image_url ?? "", true) ?? "",
        description_ar ?? "",
        description_en ?? "",
        is_active !== undefined ? Number(is_active) : 1,
        nextOrder,
        new Date().toISOString(),
        new Date().toISOString(),
      ]
    );

    return NextResponse.json({ id: Number(result.lastInsertRowid), message: "Store created" }, { status: 201 });
  } catch (error) {
    console.error("admin stores POST error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  const authError = await requirePermission(request, "stores:write");
  if (authError) return authError;

  try {
    await ensureDbInit();
    const db = getDb();

    const body = await request.json();
    const id = Number(body.id);
    if (!id) {
      return NextResponse.json({ error: "id required" }, { status: 400 });
    }
    if (!body.name_ar?.trim() && !body.name_en?.trim()) {
      return NextResponse.json({ error: "Store name required" }, { status: 400 });
    }

    await db.execute(
      "UPDATE stores SET name_ar = ?, name_en = ?, image_url = ?, description_ar = ?, description_en = ?, is_active = ?, updated_at = ? WHERE id = ?",
      [
        body.name_ar ?? "",
        body.name_en ?? "",
        sanitizeUrl(body.image_url ?? "", true) ?? "",
        body.description_ar ?? "",
        body.description_en ?? "",
        body.is_active !== undefined ? Number(body.is_active) : 1,
        new Date().toISOString(),
        id,
      ]
    );

    return NextResponse.json({ message: "Store updated" });
  } catch (error) {
    console.error("admin stores PUT error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  const authError = await requirePermission(request, "stores:write");
  if (authError) return authError;

  try {
    await ensureDbInit();
    const db = getDb();

    const { searchParams } = new URL(request.url);
    const id = Number(searchParams.get("id"));
    if (!id) {
      return NextResponse.json({ error: "id required" }, { status: 400 });
    }

    await db.batch(
      [
        { sql: "DELETE FROM store_products WHERE store_id = ?", args: [id] },
        { sql: "DELETE FROM stores WHERE id = ?", args: [id] },
      ],
      "write"
    );

    return NextResponse.json({ message: "Store deleted" });
  } catch (error) {
    console.error("admin stores DELETE error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}