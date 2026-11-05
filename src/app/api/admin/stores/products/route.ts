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

    const { searchParams } = new URL(request.url);
    const storeId = Number(searchParams.get("store_id"));
    if (!storeId) {
      return NextResponse.json({ error: "store_id required" }, { status: 400 });
    }

    const result = await db.execute(
      "SELECT * FROM store_products WHERE store_id = ? ORDER BY sort_order ASC, name_en ASC",
      [storeId]
    );

    return NextResponse.json({ products: result.rows });
  } catch (error) {
    console.error("admin store products GET error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const authError = await requirePermission(request, "stores:write");
  if (authError) return authError;

  try {
    await ensureDbInit();
    const db = getDb();

    const body = await request.json();
    const storeId = Number(body.store_id);
    if (!storeId) {
      return NextResponse.json({ error: "store_id required" }, { status: 400 });
    }
    if (!body.name_ar?.trim() && !body.name_en?.trim()) {
      return NextResponse.json({ error: "Product name required" }, { status: 400 });
    }

    const priceType = body.price_type === "gold" ? "gold" : "manual";

    const result = await db.execute(
      "INSERT INTO store_products (store_id, name_ar, name_en, description_ar, description_en, image_url, category_ar, category_en, price_type, price, gold_karat, gold_amount, gold_markup_percent, is_active, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      [
        storeId,
        body.name_ar ?? "",
        body.name_en ?? "",
        body.description_ar ?? "",
        body.description_en ?? "",
        sanitizeUrl(typeof body.image_url === "string" ? body.image_url : "", true) ?? "",
        body.category_ar ?? "",
        body.category_en ?? "",
        priceType,
        priceType === "manual" ? Number(body.price) || 0 : 0,
        body.gold_karat ?? "",
        Number(body.gold_amount) || 0,
        Number(body.gold_markup_percent) || 0,
        body.is_active !== undefined ? Number(body.is_active) : 1,
        body.sort_order ? Number(body.sort_order) : 0,
        new Date().toISOString(),
        new Date().toISOString(),
      ]
    );

    return NextResponse.json({ id: Number(result.lastInsertRowid), message: "Product created" }, { status: 201 });
  } catch (error) {
    console.error("admin store products POST error:", error);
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
      return NextResponse.json({ error: "Product name required" }, { status: 400 });
    }

    const priceType = body.price_type === "gold" ? "gold" : "manual";

    await db.execute(
      "UPDATE store_products SET name_ar = ?, name_en = ?, description_ar = ?, description_en = ?, image_url = ?, category_ar = ?, category_en = ?, price_type = ?, price = ?, gold_karat = ?, gold_amount = ?, gold_markup_percent = ?, is_active = ?, sort_order = ?, updated_at = ? WHERE id = ?",
      [
        body.name_ar ?? "",
        body.name_en ?? "",
        body.description_ar ?? "",
        body.description_en ?? "",
        sanitizeUrl(typeof body.image_url === "string" ? body.image_url : "", true) ?? "",
        body.category_ar ?? "",
        body.category_en ?? "",
        priceType,
        priceType === "manual" ? Number(body.price) || 0 : 0,
        body.gold_karat ?? "",
        Number(body.gold_amount) || 0,
        Number(body.gold_markup_percent) || 0,
        body.is_active !== undefined ? Number(body.is_active) : 1,
        body.sort_order ? Number(body.sort_order) : 0,
        new Date().toISOString(),
        id,
      ]
    );

    return NextResponse.json({ message: "Product updated" });
  } catch (error) {
    console.error("admin store products PUT error:", error);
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

    await db.execute("DELETE FROM store_products WHERE id = ?", [id]);
    return NextResponse.json({ message: "Product deleted" });
  } catch (error) {
    console.error("admin store products DELETE error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}