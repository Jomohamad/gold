import { NextRequest, NextResponse } from "next/server";
import { requirePermission, ensureDbInit } from "@/lib/admin-auth";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

const SEARCH_MAX = 200;

type Row = Record<string, unknown>;

function buildWhere(
  searchParams: URLSearchParams
): { sql: string; args: Array<string | number> } {
  const clauses: string[] = [];
  const args: Array<string | number> = [];

  const read = searchParams.get("read");
  if (read === "unread") clauses.push("is_read = 0");
  else if (read === "read") clauses.push("is_read = 1");

  const q = (searchParams.get("q") ?? "").trim().slice(0, SEARCH_MAX);
  if (q) {
    // Escape LIKE wildcards so a literal % or _ in the query is not treated
    // as a pattern. ESCAPE '\' is declared in the LIKE clause below.
    const escaped = q.replace(/[\\%_]/g, (c) => `\\${c}`);
    clauses.push(
      "(name LIKE ? ESCAPE '\\' OR email LIKE ? ESCAPE '\\' OR subject LIKE ? ESCAPE '\\' OR message LIKE ? ESCAPE '\\')"
    );
    args.push(`%${escaped}%`, `%${escaped}%`, `%${escaped}%`, `%${escaped}%`);
  }

  return {
    sql: clauses.length ? `WHERE ${clauses.join(" AND ")}` : "",
    args,
  };
}

export async function GET(request: NextRequest) {
  const authError = await requirePermission(request, "contact:read");
  if (authError) return authError;

  try {
    await ensureDbInit();
    const db = getDb();
    const { searchParams } = new URL(request.url);
    const page = Math.max(1, Number(searchParams.get("page")) || 1);
    const limit = Math.min(100, Math.max(1, Number(searchParams.get("limit")) || 50));
    const offset = (page - 1) * limit;

    const { sql: where, args } = buildWhere(searchParams);

    const [itemsResult, totalResult, unreadResult] = await Promise.all([
      db.execute(
        `SELECT id, user_id, name, email, subject, message, is_read, created_at, updated_at
           FROM contact_messages
           ${where}
          ORDER BY is_read ASC, id DESC
          LIMIT ? OFFSET ?`,
        [...args, limit, offset]
      ),
      db.execute(`SELECT COUNT(*) AS total FROM contact_messages ${where}`, args),
      db.execute("SELECT COUNT(*) AS total FROM contact_messages WHERE is_read = 0"),
    ]);

    const total = Number((totalResult.rows[0] as Row | undefined)?.total ?? 0);
    const unread = Number((unreadResult.rows[0] as Row | undefined)?.total ?? 0);

    return NextResponse.json(
      {
        messages: itemsResult.rows,
        total,
        unread,
        page,
        limit,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("admin contact GET error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

/**
 * Marks one message read/unread. Read state is a shared inbox flag: marking
 * read is an explicit team action and is never done implicitly on fetch.
 */
export async function PATCH(request: NextRequest) {
  const authError = await requirePermission(request, "contact:write");
  if (authError) return authError;

  try {
    await ensureDbInit();
    const body = await request.json().catch(() => null);
    const id = Number((body as Row | null)?.id);
    const isRead = (body as Row | null)?.is_read;
    if (!Number.isInteger(id) || id < 1 || (isRead !== 0 && isRead !== 1)) {
      return NextResponse.json({ error: "Invalid request" }, { status: 400 });
    }

    const db = getDb();
    const result = await db.execute(
      "UPDATE contact_messages SET is_read = ?, updated_at = datetime('now') WHERE id = ?",
      [isRead, id]
    );
    if (result.rowsAffected === 0) {
      return NextResponse.json({ error: "Message not found" }, { status: 404 });
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("admin contact PATCH error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
