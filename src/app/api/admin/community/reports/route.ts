import { NextRequest, NextResponse } from "next/server";
import { requirePermission, ensureDbInit } from "@/lib/admin-auth";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const authError = await requirePermission(request, "community:moderate");
  if (authError) return authError;

  try {
    await ensureDbInit();
    const db = getDb();
    const { searchParams } = new URL(request.url);
    const postId = searchParams.get("post_id");

    const result = await db.execute(
      `SELECT r.id, r.post_id, r.reason, r.author_name, r.created_at, p.title AS post_title
       FROM community_reports r
       LEFT JOIN community_posts p ON p.id = r.post_id
       ${postId ? "WHERE r.post_id = ?" : ""}
       ORDER BY r.id DESC`,
      postId ? [Number(postId)] : []
    );

    return NextResponse.json({
      reports: result.rows.map((row) => ({
        id: Number(row.id),
        post_id: Number(row.post_id),
        reason: String(row.reason),
        author_name: String(row.author_name),
        created_at: String(row.created_at),
        post_title: row.post_title ? String(row.post_title) : null,
      })),
    });
  } catch (error) {
    console.error("admin community reports GET error:", error);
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
    const postId = searchParams.get("post_id");

    if (id) {
      await db.execute("DELETE FROM community_reports WHERE id = ?", [Number(id)]);
    } else if (postId) {
      await db.execute("DELETE FROM community_reports WHERE post_id = ?", [Number(postId)]);
    } else {
      return NextResponse.json({ error: "id or post_id required" }, { status: 400 });
    }

    return NextResponse.json({ message: "Report(s) deleted" });
  } catch (error) {
    console.error("admin community reports DELETE error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}