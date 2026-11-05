import { NextRequest, NextResponse } from "next/server";
import { requirePermission, ensureDbInit } from "@/lib/admin-auth";
import { getDb, normalizeBlockFields } from "@/lib/db";
import { sanitizeUrl } from "@/lib/news-content";

interface Validation {
  error?: string;
}

function validateAdFields(body: Record<string, unknown>): Validation {
  const title_ar = typeof body.title_ar === "string" ? body.title_ar.trim() : "";
  const title_en = typeof body.title_en === "string" ? body.title_en.trim() : "";
  const content_ar = typeof body.content_ar === "string" ? body.content_ar.trim() : "";
  const content_en = typeof body.content_en === "string" ? body.content_en.trim() : "";
  const image_url = sanitizeUrl(typeof body.image_url === "string" ? body.image_url : "", true) ?? "";

  if (!(title_ar || title_en || content_ar || content_en || image_url)) {
    return { error: "At least one title or an image is required (title_ar / title_en / image_url)" };
  }
  if (title_ar && !content_ar) {
    return { error: "An Arabic title requires Arabic content (content_ar)" };
  }
  if (title_en && !content_en) {
    return { error: "An English title requires English content (content_en)" };
  }
  return {};
}

async function computeNextPriority(): Promise<number> {
  const db = getDb();
  const result = await db.execute("SELECT MAX(priority) AS m FROM announcements");
  const max = Number(result.rows[0]?.m ?? 0);
  return Number.isFinite(max) && max > 0 ? max + 1 : 1;
}

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function asNullableString(value: unknown): string | null {
  return typeof value === "string" && value ? value : null;
}

function asNumber(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

export async function GET(request: NextRequest) {
  const authError = await requirePermission(request, "announcements:write");
  if (authError) return authError;

  try {
    await ensureDbInit();
    const db = getDb();

    const result = await db.execute("SELECT * FROM announcements ORDER BY priority DESC, created_at DESC");
    return NextResponse.json({ announcements: result.rows });
  } catch (error) {
    console.error("admin announcements GET error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const authError = await requirePermission(request, "announcements:write");
  if (authError) return authError;

  try {
    await ensureDbInit();
    const db = getDb();

    const body: Record<string, unknown> = await request.json();
    const {
      title_ar,
      title_en,
      content_ar,
      content_en,
      image_url,
      is_active,
      priority,
      start_date,
      end_date,
      block_mode,
      block_start,
      block_end,
    } = body;

    const validation = validateAdFields(body);
    if (validation.error) {
      return NextResponse.json({ error: validation.error }, { status: 400 });
    }

    const finalPriority =
      typeof priority === "number" && Number.isFinite(priority) && priority > 0
        ? Math.round(priority)
        : await computeNextPriority();

    const bf = normalizeBlockFields({ block_mode, block_start, block_end });

    const result = await db.execute(
      "INSERT INTO announcements (title_ar, title_en, content_ar, content_en, image_url, is_active, priority, start_date, end_date, block_mode, block_start, block_end) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      [
        asString(title_ar),
        asString(title_en),
        asString(content_ar),
        asString(content_en),
        asString(image_url),
        asNumber(is_active, 1),
        finalPriority,
        asNullableString(start_date),
        asNullableString(end_date),
        bf.block_mode,
        bf.block_start,
        bf.block_end,
      ]
    );

    return NextResponse.json({ id: Number(result.lastInsertRowid), message: "Announcement added" }, { status: 201 });
  } catch (error) {
    console.error("admin announcements POST error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  const authError = await requirePermission(request, "announcements:write");
  if (authError) return authError;

  try {
    await ensureDbInit();
    const db = getDb();

    const body: Record<string, unknown> = await request.json();
    const { id, title_ar, title_en, content_ar, content_en, image_url, is_active, priority, start_date, end_date, block_mode, block_start, block_end } =
      body;

    if (!id) {
      return NextResponse.json({ error: "id required" }, { status: 400 });
    }

    const validation = validateAdFields(body);
    if (validation.error) {
      return NextResponse.json({ error: validation.error }, { status: 400 });
    }

    const bf = normalizeBlockFields({ block_mode, block_start, block_end });

    await db.execute(
      "UPDATE announcements SET title_ar = ?, title_en = ?, content_ar = ?, content_en = ?, image_url = ?, is_active = ?, priority = ?, start_date = ?, end_date = ?, block_mode = ?, block_start = ?, block_end = ? WHERE id = ?",
      [
        asString(title_ar),
        asString(title_en),
        asString(content_ar),
        asString(content_en),
        asString(image_url),
        asNumber(is_active, 1),
        asNumber(priority, 0),
        asNullableString(start_date),
        asNullableString(end_date),
        bf.block_mode,
        bf.block_start,
        bf.block_end,
        Number(id),
      ]
    );

    return NextResponse.json({ message: "Announcement updated" });
  } catch (error) {
    console.error("admin announcements PUT error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  const authError = await requirePermission(request, "announcements:write");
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
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}