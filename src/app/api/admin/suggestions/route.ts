import { NextRequest, NextResponse } from "next/server";
import { requirePermission, ensureDbInit } from "@/lib/admin-auth";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

const ALLOWED_STATUS = new Set(["new", "reviewing", "accepted", "rejected", "archived"]);
const ADMIN_NOTE_MAX = 2000;

export async function GET(request: NextRequest) {
  const authError = await requirePermission(request, "suggestions:write");
  if (authError) return authError;

  try {
    await ensureDbInit();
    const db = getDb();
    const { searchParams } = new URL(request.url);
    const status = searchParams.get("status") ?? "";
    const page = Math.max(1, Number(searchParams.get("page")) || 1);
    const limit = Math.min(100, Math.max(1, Number(searchParams.get("limit")) || 50));
    const offset = (page - 1) * limit;

    const where = status && ALLOWED_STATUS.has(status) ? "WHERE status = ?" : "";
    const whereArgs = status && ALLOWED_STATUS.has(status) ? [status] : [];

    const [itemsResult, countResult] = await Promise.all([
      db.execute(
        `SELECT id, author_name, content, status, admin_note, created_at, updated_at
         FROM suggestions ${where} ORDER BY id DESC LIMIT ? OFFSET ?`,
        [...whereArgs, limit, offset]
      ),
      db.execute(`SELECT COUNT(*) as count FROM suggestions ${where}`, whereArgs),
    ]);

    return NextResponse.json({
      suggestions: itemsResult.rows.map((row) => ({
        id: Number(row.id),
        author_name: String(row.author_name),
        content: String(row.content),
        status: String(row.status),
        admin_note: String(row.admin_note),
        created_at: String(row.created_at),
        updated_at: String(row.updated_at),
      })),
      total: Number((countResult.rows[0] as Record<string, unknown> | undefined)?.count ?? 0),
      page,
      limit,
    });
  } catch (error) {
    console.error("admin suggestions GET error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  const authError = await requirePermission(request, "suggestions:write");
  if (authError) return authError;

  try {
    await ensureDbInit();
    const db = getDb();
    const { id, status, admin_note } = await request.json();

    if (!id) {
      return NextResponse.json({ error: "id required" }, { status: 400 });
    }

    const checks: string[] = [];
    const args: (string | number)[] = [];

    if (status !== undefined) {
      if (!ALLOWED_STATUS.has(String(status))) {
        return NextResponse.json({ error: "Invalid status" }, { status: 400 });
      }
      checks.push("status = ?");
      args.push(String(status));
    }

    if (admin_note !== undefined) {
      const cleanNote = String(admin_note).replace(/[<>]/g, "").slice(0, ADMIN_NOTE_MAX);
      checks.push("admin_note = ?");
      args.push(cleanNote);
    }

    if (checks.length === 0) {
      return NextResponse.json({ error: "Nothing to update" }, { status: 400 });
    }

    args.push(Number(id));
    await db.execute(
      `UPDATE suggestions SET ${checks.join(", ")}, updated_at = datetime('now') WHERE id = ?`,
      args
    );

    return NextResponse.json({ message: "Suggestion updated" });
  } catch (error) {
    console.error("admin suggestions PATCH error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  const authError = await requirePermission(request, "suggestions:write");
  if (authError) return authError;

  try {
    await ensureDbInit();
    const db = getDb();
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    if (!id) {
      return NextResponse.json({ error: "id required" }, { status: 400 });
    }

    await db.execute("DELETE FROM suggestions WHERE id = ?", [Number(id)]);
    return NextResponse.json({ message: "Suggestion deleted" });
  } catch (error) {
    console.error("admin suggestions DELETE error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}