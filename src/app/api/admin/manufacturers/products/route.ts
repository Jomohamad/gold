import { NextRequest, NextResponse } from "next/server";
import { ensureDbInit, requirePermission } from "@/lib/admin-auth";
import { getDb } from "@/lib/db";
import { sanitizeUrl } from "@/lib/news-content";
import { checkDurableRateLimit, getClientIp } from "@/lib/rate-limit";
import { parseManufacturerProductBody } from "@/lib/manufacturers";

export const dynamic = "force-dynamic";

async function manufacturerExists(id: number): Promise<boolean> {
  const db = getDb();
  const result = await db.execute("SELECT id FROM gold_manufacturers WHERE id = ?", [id]);
  return result.rows.length > 0;
}

function resolveVerifiedAt(status: string, raw: string | null): string | null {
  if (raw) {
    const parsed = new Date(raw);
    if (!Number.isNaN(parsed.getTime())) return parsed.toISOString();
  }
  return status === "verified" ? new Date().toISOString() : null;
}

export async function GET(request: NextRequest) {
  const authError = await requirePermission(request, "prices:write");
  if (authError) return authError;

  try {
    await ensureDbInit();
    const db = getDb();
    const { searchParams } = new URL(request.url);
    const manufacturerId = Number(searchParams.get("manufacturer_id"));
    if (!Number.isInteger(manufacturerId) || manufacturerId <= 0) {
      return NextResponse.json({ error: "manufacturer_id required" }, { status: 400 });
    }
    const result = await db.execute(
      `SELECT * FROM gold_manufacturer_products
       WHERE manufacturer_id = ?
       ORDER BY sort_order ASC, weight_grams ASC, id ASC`,
      [manufacturerId]
    );
    return NextResponse.json({ products: result.rows });
  } catch (error) {
    console.error("admin manufacturer products GET error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const authError = await requirePermission(request, "prices:write");
  if (authError) return authError;

  const ip = getClientIp(request) || "unknown";
  if (!(await checkDurableRateLimit(`admin-manufacturer-products:post:${ip}`, 60, 60_000))) {
    return NextResponse.json({ error: "Too many requests. Try again shortly." }, { status: 429 });
  }

  const body = await request.json().catch(() => null);
  const parsed = parseManufacturerProductBody(body);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  const sourceUrl = parsed.value.source_url ? sanitizeUrl(parsed.value.source_url) : "";
  if (parsed.value.source_url && sourceUrl === null) {
    return NextResponse.json({ error: "Invalid source URL" }, { status: 400 });
  }

  try {
    await ensureDbInit();
    if (!(await manufacturerExists(parsed.value.manufacturer_id))) {
      return NextResponse.json({ error: "Manufacturer not found" }, { status: 404 });
    }

    const db = getDb();
    const input = parsed.value;
    const now = new Date().toISOString();
    const result = await db.execute(
      `INSERT INTO gold_manufacturer_products
        (manufacturer_id, name_ar, name_en, product_type, weight_grams, karat,
         making_charge_egp_per_gram, making_charge_percent, cashback_percent,
         retail_price_egp_per_gram, buyback_price_egp_per_gram, conditions_ar, conditions_en,
         notes_ar, notes_en, source_url, verification_status, verified_at, is_public,
         sort_order, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        input.manufacturer_id,
        input.name_ar,
        input.name_en,
        input.product_type,
        input.weight_grams,
        input.karat,
        input.making_charge_egp_per_gram,
        input.making_charge_percent,
        input.cashback_percent,
        input.retail_price_egp_per_gram,
        input.buyback_price_egp_per_gram,
        input.conditions_ar,
        input.conditions_en,
        input.notes_ar,
        input.notes_en,
        sourceUrl ?? "",
        input.verification_status,
        resolveVerifiedAt(input.verification_status, input.verified_at),
        input.is_public,
        input.sort_order,
        now,
        now,
      ]
    );

    return NextResponse.json(
      { id: Number(result.lastInsertRowid), message: "Product created" },
      { status: 201 }
    );
  } catch (error) {
    console.error("admin manufacturer products POST error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  const authError = await requirePermission(request, "prices:write");
  if (authError) return authError;

  const ip = getClientIp(request) || "unknown";
  if (!(await checkDurableRateLimit(`admin-manufacturer-products:put:${ip}`, 60, 60_000))) {
    return NextResponse.json({ error: "Too many requests. Try again shortly." }, { status: 429 });
  }

  const body = await request.json().catch(() => null);
  const id = Number((body as { id?: unknown } | null)?.id);
  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: "id required" }, { status: 400 });
  }

  const parsed = parseManufacturerProductBody(body);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  const sourceUrl = parsed.value.source_url ? sanitizeUrl(parsed.value.source_url) : "";
  if (parsed.value.source_url && sourceUrl === null) {
    return NextResponse.json({ error: "Invalid source URL" }, { status: 400 });
  }

  try {
    await ensureDbInit();
    if (!(await manufacturerExists(parsed.value.manufacturer_id))) {
      return NextResponse.json({ error: "Manufacturer not found" }, { status: 404 });
    }

    const db = getDb();
    const input = parsed.value;
    const result = await db.execute(
      `UPDATE gold_manufacturer_products SET
        manufacturer_id = ?, name_ar = ?, name_en = ?, product_type = ?, weight_grams = ?,
        karat = ?, making_charge_egp_per_gram = ?, making_charge_percent = ?, cashback_percent = ?,
        retail_price_egp_per_gram = ?, buyback_price_egp_per_gram = ?, conditions_ar = ?,
        conditions_en = ?, notes_ar = ?, notes_en = ?, source_url = ?, verification_status = ?,
        verified_at = ?, is_public = ?, sort_order = ?, updated_at = ?
       WHERE id = ?`,
      [
        input.manufacturer_id,
        input.name_ar,
        input.name_en,
        input.product_type,
        input.weight_grams,
        input.karat,
        input.making_charge_egp_per_gram,
        input.making_charge_percent,
        input.cashback_percent,
        input.retail_price_egp_per_gram,
        input.buyback_price_egp_per_gram,
        input.conditions_ar,
        input.conditions_en,
        input.notes_ar,
        input.notes_en,
        sourceUrl ?? "",
        input.verification_status,
        resolveVerifiedAt(input.verification_status, input.verified_at),
        input.is_public,
        input.sort_order,
        new Date().toISOString(),
        id,
      ]
    );

    if (Number(result.rowsAffected) === 0) {
      return NextResponse.json({ error: "Product not found" }, { status: 404 });
    }
    return NextResponse.json({ success: true, message: "Product updated" });
  } catch (error) {
    console.error("admin manufacturer products PUT error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  const authError = await requirePermission(request, "prices:write");
  if (authError) return authError;

  const ip = getClientIp(request) || "unknown";
  if (!(await checkDurableRateLimit(`admin-manufacturer-products:del:${ip}`, 60, 60_000))) {
    return NextResponse.json({ error: "Too many requests. Try again shortly." }, { status: 429 });
  }

  const { searchParams } = new URL(request.url);
  const id = Number(searchParams.get("id"));
  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: "id required" }, { status: 400 });
  }

  try {
    await ensureDbInit();
    const db = getDb();
    const result = await db.execute("DELETE FROM gold_manufacturer_products WHERE id = ?", [id]);
    if (Number(result.rowsAffected) === 0) {
      return NextResponse.json({ error: "Product not found" }, { status: 404 });
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("admin manufacturer products DELETE error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
