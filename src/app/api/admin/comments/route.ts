import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requirePermission } from "@/lib/admin-auth";

export const dynamic = "force-dynamic";

const MAX_MODERATION_ROWS = 200;

/**
 * Comment moderation for the admin dashboard.
 *
 * Requires an authenticated owner or manager on every method (checked server
 * side), so the moderation screen cannot be reached by an anonymous visitor even
 * if the UI link is known.
 */
export async function GET(request: NextRequest) {
  const denied = await requirePermission(request, "community:moderate");
  if (denied) return denied;

  try {
    const db = getDb();
    const { searchParams } = new URL(request.url);
    const postId = Number(searchParams.get("postId"));
    const filter = searchParams.get("filter") === "hidden" ? "hidden" : "all";

    const where: string[] = [];
    const args: Array<string | number> = [];

    if (Number.isInteger(postId) && postId > 0) {
      where.push("c.post_id = ?");
      args.push(postId);
    }
    if (filter === "hidden") {
      where.push("c.status <> 'approved'");
    }
    const whereSql = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";

    const result = await db.execute(
      `SELECT c.id, c.post_id, c.parent_id, c.content, c.status, c.created_at, c.updated_at,
              COALESCE(u.name, '') AS author_name,
              COALESCE(u.email, '') AS author_email,
              COALESCE(p.title, '') AS post_title
       FROM post_comments c
       LEFT JOIN users u ON u.id = c.user_id
       LEFT JOIN community_posts p ON p.id = c.post_id
       ${whereSql}
       ORDER BY c.id DESC
       LIMIT ${MAX_MODERATION_ROWS}`,
      args
    );

    const comments = result.rows.map((raw) => {
      const row = raw as Record<string, unknown>;
      return {
        id: Number(row.id),
        post_id: Number(row.post_id),
        post_title: String(row.post_title ?? ""),
        parent_id:
          row.parent_id === null || row.parent_id === undefined ? null : Number(row.parent_id),
        content: String(row.content ?? ""),
        status: String(row.status ?? "approved"),
        author_name: String(row.author_name ?? ""),
        author_email: String(row.author_email ?? ""),
        created_at: String(row.created_at ?? ""),
      };
    });

    return NextResponse.json({ comments });
  } catch (error) {
    console.error("admin comments GET error:", error);
    return NextResponse.json({ error: "Could not load comments" }, { status: 500 });
  }
}

/** Hides or restores a comment. `status` must be `approved` or `hidden`. */
export async function PATCH(request: NextRequest) {
  const denied = await requirePermission(request, "community:moderate");
  if (denied) return denied;

  let body: { id?: unknown; status?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  const id = Number(body.id);
  const status = String(body.status ?? "");

  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: "Invalid comment" }, { status: 400 });
  }
  if (status !== "approved" && status !== "hidden") {
    return NextResponse.json({ error: "Status must be approved or hidden" }, { status: 400 });
  }

  try {
    const db = getDb();
    const result = await db.execute(
      "UPDATE post_comments SET status = ?, updated_at = datetime('now') WHERE id = ?",
      [status, id]
    );
    if (Number(result.rowsAffected ?? 0) === 0) {
      return NextResponse.json({ error: "Comment not found" }, { status: 404 });
    }
    return NextResponse.json({ id, status });
  } catch (error) {
    console.error("admin comments PATCH error:", error);
    return NextResponse.json({ error: "Could not update the comment" }, { status: 500 });
  }
}

/** Permanently removes a comment and any replies to it. */
export async function DELETE(request: NextRequest) {
  const denied = await requirePermission(request, "community:moderate");
  if (denied) return denied;

  const id = Number(new URL(request.url).searchParams.get("id"));
  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: "Invalid comment" }, { status: 400 });
  }

  try {
    const db = getDb();
    await db.execute("DELETE FROM post_comments WHERE parent_id = ?", [id]);
    const result = await db.execute("DELETE FROM post_comments WHERE id = ?", [id]);
    if (Number(result.rowsAffected ?? 0) === 0) {
      return NextResponse.json({ error: "Comment not found" }, { status: 404 });
    }
    return NextResponse.json({ id });
  } catch (error) {
    console.error("admin comments DELETE error:", error);
    return NextResponse.json({ error: "Could not delete the comment" }, { status: 500 });
  }
}