import { NextRequest, NextResponse } from "next/server";
import { getDb, ensureInitialized } from "@/lib/db";
import { postIsVisible } from "@/lib/community";
import { requirePageDataEnabled } from "@/lib/page-guard";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, { params }: Props) {
  const denied = await requirePageDataEnabled(request, "community");
  if (denied) return denied;

  const { id } = await params;
  const numId = Number(id);
  if (!Number.isInteger(numId) || numId <= 0) {
    return NextResponse.json({ error: "Invalid post id" }, { status: 400 });
  }

  try {
    await ensureInitialized();
    const db = getDb();
    const result = await db.execute(
      `SELECT id, title, content, author_name, status, is_hidden, report_count, created_at, updated_at
       FROM community_posts WHERE id = ?`,
      [numId]
    );
    const row = result.rows[0] as Record<string, unknown> | undefined;
    if (!row) {
      return NextResponse.json({ error: "Post not found" }, { status: 404 });
    }
    if (!postIsVisible(String(row.status), Number(row.is_hidden))) {
      return NextResponse.json({ error: "Post not found" }, { status: 404 });
    }

    return NextResponse.json({
      post: {
        id: Number(row.id),
        title: String(row.title),
        content: String(row.content),
        author_name: String(row.author_name),
        created_at: String(row.created_at),
      },
    });
  } catch (error) {
    console.error("community detail GET error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}