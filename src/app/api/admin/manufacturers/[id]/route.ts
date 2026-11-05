import { NextRequest, NextResponse } from "next/server";
import { ensureDbInit, requirePermission } from "@/lib/admin-auth";
import { getDb } from "@/lib/db";
import { sanitizeUrl } from "@/lib/news-content";
import { checkDurableRateLimit, getClientIp } from "@/lib/rate-limit";
import { parseManufacturerBody } from "@/lib/manufacturers";

export const dynamic = "force-dynamic";

function parseId(raw: string): number | null {
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authError = await requirePermission(request, "prices:write");
  if (authError) return authError;

  const ip = getClientIp(request) || "unknown";
  if (!(await checkDurableRateLimit(`admin-manufacturers:put:${ip}`, 60, 60_000))) {
    return NextResponse.json({ error: "Too many requests. Try again shortly." }, { status: 429 });
  }

  const { id: rawId } = await params;
  const id = parseId(rawId);
  if (!id) return NextResponse.json({ error: "Invalid id" }, { status: 400 });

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
    const result = await db.execute(
      `UPDATE gold_manufacturers SET
        slug = ?, name_ar = ?, name_en = ?, logo_url = ?, country = ?, website_url = ?,
        description_ar = ?, description_en = ?, is_active = ?, sort_order = ?, updated_at = ?
       WHERE id = ?`,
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
        new Date().toISOString(),
        id,
      ]
    );

    if (Number(result.rowsAffected) === 0) {
      return NextResponse.json({ error: "Manufacturer not found" }, { status: 404 });
    }
    return NextResponse.json({ success: true, message: "Manufacturer updated" });
  } catch (error) {
    const message = (error as Error).message ?? "";
    if (message.includes("UNIQUE")) {
      return NextResponse.json({ error: "That slug is already in use" }, { status: 409 });
    }
    console.error("admin manufacturers PUT error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authError = await requirePermission(request, "prices:write");
  if (authError) return authError;

  const ip = getClientIp(request) || "unknown";
  if (!(await checkDurableRateLimit(`admin-manufacturers:del:${ip}`, 60, 60_000))) {
    return NextResponse.json({ error: "Too many requests. Try again shortly." }, { status: 429 });
  }

  const { id: rawId } = await params;
  const id = parseId(rawId);
  if (!id) return NextResponse.json({ error: "Invalid id" }, { status: 400 });

  try {
    await ensureDbInit();
    const db = getDb();
    await db.execute("DELETE FROM gold_manufacturer_products WHERE manufacturer_id = ?", [id]);
    const result = await db.execute("DELETE FROM gold_manufacturers WHERE id = ?", [id]);
    if (Number(result.rowsAffected) === 0) {
      return NextResponse.json({ error: "Manufacturer not found" }, { status: 404 });
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("admin manufacturers DELETE error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
