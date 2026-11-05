import { NextRequest, NextResponse } from "next/server";
import { requirePermission, ensureDbInit } from "@/lib/admin-auth";
import { getDb } from "@/lib/db";
import { sanitizeUrl } from "@/lib/news-content";

function validateNewsFields(body: Record<string, unknown>): string | null {
  const title_ar = typeof body.title_ar === "string" ? body.title_ar.trim() : "";
  const title_en = typeof body.title_en === "string" ? body.title_en.trim() : "";
  const summary_ar = typeof body.summary_ar === "string" ? body.summary_ar.trim() : "";
  const summary_en = typeof body.summary_en === "string" ? body.summary_en.trim() : "";
  const content_ar = typeof body.content_ar === "string" ? body.content_ar.trim() : "";
  const content_en = typeof body.content_en === "string" ? body.content_en.trim() : "";

  if (!title_ar && !title_en) {
    return "At least one title is required (title_ar / title_en)";
  }
  if (title_ar && (!summary_ar || !content_ar)) {
    return "An Arabic title requires Arabic summary and content (summary_ar / content_ar)";
  }
  if (title_en && (!summary_en || !content_en)) {
    return "An English title requires English summary and content (summary_en / content_en)";
  }
  return null;
}

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function asNullableString(value: unknown): string | null {
  return typeof value === "string" && value ? value : null;
}

/**
 * Image and article source URLs are rendered into `src`/`href` on public pages,
 * so they must carry an allowed scheme. sanitizeUrl rejects `javascript:`,
 * `data:` and everything else, which closes stored-XSS via source_url.
 */
function asSafeUrl(value: unknown, allowDataImage = true): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  return sanitizeUrl(value, allowDataImage);
}

function asNumber(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

export async function GET(request: NextRequest) {
  const authError = await requirePermission(request, "news:write");
  if (authError) return authError;

  try {
    await ensureDbInit();
    const db = getDb();
    const result = await db.execute("SELECT * FROM news ORDER BY published_at DESC, id DESC");
    return NextResponse.json({ news: result.rows });
  } catch (error) {
    console.error("admin news GET error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const authError = await requirePermission(request, "news:write");
  if (authError) return authError;

  try {
    await ensureDbInit();
    const db = getDb();

    const body: Record<string, unknown> = await request.json();
    const {
      title_ar,
      title_en,
      summary_ar,
      summary_en,
      content_ar,
      content_en,
      image_url,
      source_url,
      is_active,
      published_at,
    } = body;

    const validationError = validateNewsFields(body);
    if (validationError) {
      return NextResponse.json({ error: validationError }, { status: 400 });
    }

    const result = await db.execute(
      `INSERT INTO news (title_ar, title_en, summary_ar, summary_en, content_ar, content_en, image_url, source_url, is_active, published_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        asString(title_ar),
        asString(title_en),
        asString(summary_ar),
        asString(summary_en),
        asString(content_ar),
        asString(content_en),
        asSafeUrl(image_url),
        asSafeUrl(source_url),
        asNumber(is_active, 1),
        asNullableString(published_at),
      ]
    );

    return NextResponse.json({ id: Number(result.lastInsertRowid), message: "News article added" }, { status: 201 });
  } catch (error) {
    console.error("admin news POST error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  const authError = await requirePermission(request, "news:write");
  if (authError) return authError;

  try {
    await ensureDbInit();
    const db = getDb();

    const body: Record<string, unknown> = await request.json();
    const {
      id,
      title_ar,
      title_en,
      summary_ar,
      summary_en,
      content_ar,
      content_en,
      image_url,
      source_url,
      is_active,
      published_at,
    } = body;

    if (!id) {
      return NextResponse.json({ error: "id required" }, { status: 400 });
    }

    const validationError = validateNewsFields(body);
    if (validationError) {
      return NextResponse.json({ error: validationError }, { status: 400 });
    }

    await db.execute(
      `UPDATE news
       SET title_ar = ?, title_en = ?, summary_ar = ?, summary_en = ?, content_ar = ?, content_en = ?,
           image_url = ?, source_url = ?, is_active = ?, published_at = ?, updated_at = datetime('now')
       WHERE id = ?`,
      [
        asString(title_ar),
        asString(title_en),
        asString(summary_ar),
        asString(summary_en),
        asString(content_ar),
        asString(content_en),
        asSafeUrl(image_url),
        asSafeUrl(source_url),
        asNumber(is_active, 1),
        asNullableString(published_at),
        Number(id),
      ]
    );

    return NextResponse.json({ message: "News article updated" });
  } catch (error) {
    console.error("admin news PUT error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  const authError = await requirePermission(request, "news:write");
  if (authError) return authError;

  try {
    await ensureDbInit();
    const db = getDb();

    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");

    if (!id) {
      return NextResponse.json({ error: "id required" }, { status: 400 });
    }

    await db.execute("DELETE FROM news WHERE id = ?", [id]);
    return NextResponse.json({ message: "News article deleted" });
  } catch (error) {
    console.error("admin news DELETE error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}