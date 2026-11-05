import { NextRequest, NextResponse } from "next/server";
import { ensureDbInit, requirePermission } from "@/lib/admin-auth";
import { getDb } from "@/lib/db";
import { sanitizeUrl } from "@/lib/news-content";
import { checkDurableRateLimit, getClientIp } from "@/lib/rate-limit";
import { parseManufacturerBody } from "@/lib/manufacturers";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const authError = await requirePermission(request, "prices:write");
  if (authError) return authError;

  try {
    await ensureDbInit();
    const db = getDb();
    const result = await db.execute(
      `SELECT m.*, (SELECT COUNT(*) FROM gold_manufacturer_products p WHERE p.manufacturer_id = m.id) AS product_count
       FROM gold_manufacturers m
       ORDER BY m.sort_order ASC, m.name_en ASC, m.id ASC`
    );
    return NextResponse.json({ manufacturers: result.rows });
  } catch (error) {
    console.error("admin manufacturers GET error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const authError = await requirePermission(request, "prices:write");
  if (authError) return authError;

  const ip = getClientIp(request) || "unknown";
  if (!(await checkDurableRateLimit(`admin-manufacturers:post:${ip}`, 30, 60_000))) {
    return NextResponse.json({ error: "Too many requests. Try again shortly." }, { status: 429 });
  }

  const body = await request.json().catch(() => null);
  const parsed = parseManufacturerBody(body);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  const logoUrl = parsed.value.logo_url ? sanitizeUrl(parsed.value.logo_url, true) : "";
  const websiteUrl = parsed.value.website_url ? sanitizeUrl(parsed.value.website_url) : "";
  if (parsed.value.logo_url && logoUrl === null) {
    return NextResponse.json({ error: "Invalid logo URL" }, { status: 400 });
  }
  if (parsed.value.website_url && websiteUrl === null) {
    return NextResponse.json({ error: "Invalid website URL" }, { status: 400 });
  }

  try {
    await ensureDbInit();
    const db = getDb();
    const input = parsed.value;
    const now = new Date().toISOString();
    const result = await db.execute(
      `INSERT INTO gold_manufacturers
        (slug, name_ar, name_en, logo_url, country, website_url, description_ar, description_en,
         is_active, sort_order, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        input.slug,
        input.name_ar,
        input.name_en,
        logoUrl ?? "",
        input.country,
        websiteUrl ?? "",
        input.description_ar,
        input.description_en,
        input.is_active,
        input.sort_order,
        now,
        now,
      ]
    );

    return NextResponse.json(
      { id: Number(result.lastInsertRowid), message: "Manufacturer created" },
      { status: 201 }
    );
  } catch (error) {
    const message = (error as Error).message ?? "";
    if (message.includes("UNIQUE")) {
      return NextResponse.json({ error: "That slug is already in use" }, { status: 409 });
    }
    console.error("admin manufacturers POST error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
