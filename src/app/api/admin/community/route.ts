import { NextRequest, NextResponse } from "next/server";
import { requirePermission, ensureDbInit } from "@/lib/admin-auth";
import { getDb } from "@/lib/db";
import { POST_CONTENT_MAX, sanitizeCommunityContent, sanitizeTitle } from "@/lib/community";
import { richContentToPlainText } from "@/lib/news-content";

export const dynamic = "force-dynamic";

const ALLOWED_STATUS = new Set(["pending", "approved", "hidden", "deleted"]);

export async function GET(request: NextRequest) {
  const authError = await requirePermission(request, "community:moderate");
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
        `SELECT id, title, author_name, status, is_hidden, report_count, created_at, updated_at,
                (SELECT COUNT(*) FROM post_views    WHERE post_id = community_posts.id) AS views,
                (SELECT COUNT(*) FROM post_likes    WHERE post_id = community_posts.id) AS likes,
                (SELECT COUNT(*) FROM post_comments WHERE post_id = community_posts.id AND parent_id IS NULL AND status = 'approved') AS comments,
                (SELECT COUNT(*) FROM post_comments WHERE post_id = community_posts.id AND parent_id IS NOT NULL AND status = 'approved') AS replies
         FROM community_posts ${where} ORDER BY report_count DESC, id DESC LIMIT ? OFFSET ?`,
        [...whereArgs, limit, offset]
      ),
      db.execute(
        `SELECT COUNT(*) as count FROM community_posts ${where}`,
        whereArgs
      ),
    ]);

    return NextResponse.json({
      posts: itemsResult.rows.map((row) => ({
        id: Number(row.id),
        title: String(row.title),
        author_name: String(row.author_name),
        status: String(row.status),
        is_hidden: Number(row.is_hidden),
        report_count: Number(row.report_count),
        created_at: String(row.created_at),
        updated_at: String(row.updated_at),
        views: Number(row.views ?? 0),
        likes: Number(row.likes ?? 0),
        comments: Number(row.comments ?? 0),
        replies: Number(row.replies ?? 0),
      })),
      total: Number((countResult.rows[0] as Record<string, unknown> | undefined)?.count ?? 0),
      page,
      limit,
    });
  } catch (error) {
    console.error("admin community GET error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  const authError = await requirePermission(request, "community:moderate");
  if (authError) return authError;

  try {
    await ensureDbInit();
    const db = getDb();
    const { id, status, title } = await request.json();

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

    if (title !== undefined) {
      const cleanTitle = sanitizeTitle(String(title));
      if (!cleanTitle) {
        return NextResponse.json({ error: "Title is required" }, { status: 400 });
      }
      checks.push("title = ?");
      args.push(cleanTitle);
    }

    if (checks.length === 0) {
      return NextResponse.json({ error: "Nothing to update" }, { status: 400 });
    }

    args.push(Number(id));
    await db.execute(
      `UPDATE community_posts SET ${checks.join(", ")}, updated_at = datetime('now') WHERE id = ?`,
      args
    );

    return NextResponse.json({ message: "Post updated" });
  } catch (error) {
    console.error("admin community PATCH error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  const authError = await requirePermission(request, "community:moderate");
  if (authError) return authError;

  try {
    await ensureDbInit();
    const db = getDb();
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    if (!id) {
      return NextResponse.json({ error: "id required" }, { status: 400 });
    }

    const postId = Number(id);
    await db.execute("DELETE FROM community_posts WHERE id = ?", [postId]);
    await db.execute("DELETE FROM community_reports WHERE post_id = ?", [postId]);
    // Engagement rows belong to the post, so they must not be left behind.
    await db.execute("DELETE FROM post_comments WHERE post_id = ?", [postId]);
    await db.execute("DELETE FROM post_likes WHERE post_id = ?", [postId]);
    await db.execute("DELETE FROM post_views WHERE post_id = ?", [postId]);
    return NextResponse.json({ message: "Post deleted" });
  } catch (error) {
    console.error("admin community DELETE error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

/**
 * Limited content rewrite used when an admin edits a post body. Kept minimal;
 * the public POST route already sanitizes everything before it is stored.
 */
export async function PUT(request: NextRequest) {
  const authError = await requirePermission(request, "community:moderate");
  if (authError) return authError;

  try {
    await ensureDbInit();
    const db = getDb();
    const { id, content } = await request.json();

    if (!id) {
      return NextResponse.json({ error: "id required" }, { status: 400 });
    }
    if (typeof content !== "string" || !content.trim()) {
      return NextResponse.json({ error: "content required" }, { status: 400 });
    }
    if (content.length > POST_CONTENT_MAX) {
      return NextResponse.json({ error: "content too long" }, { status: 400 });
    }

    const clean = sanitizeCommunityContent(content);
    if (richContentToPlainText(clean).length < 5) {
      return NextResponse.json({ error: "content too short" }, { status: 400 });
    }

    await db.execute(
      "UPDATE community_posts SET content = ?, updated_at = datetime('now') WHERE id = ?",
      [clean, Number(id)]
    );

    return NextResponse.json({ message: "Post updated" });
  } catch (error) {
    console.error("admin community PUT error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}