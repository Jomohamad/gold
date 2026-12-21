import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/user-auth";
import { checkDurableRateLimit, getClientIp } from "@/lib/rate-limit";
import {
  postIsPublic,
  getPostEngagement,
  getPostComments,
} from "@/lib/community-engagement";
import { requirePageDataEnabled } from "@/lib/page-guard";
import { safeEnqueueAutomationJob } from "@/lib/automation/queue";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/**
 * A post's real engagement plus its approved comment thread.
 *
 * Readable by anonymous visitors, so commenting never becomes a barrier to
 * reading. `viewerId` only decides whether the reply/report controls are the
 * member's own; it never changes which numbers are returned.
 */
export async function GET(request: NextRequest, context: Ctx) {
  const denied = await requirePageDataEnabled(request, "community");
  if (denied) return denied;

  const { id } = await context.params;
  const postId = Number(id);
  if (!Number.isInteger(postId) || postId <= 0) {
    return NextResponse.json({ error: "Invalid post" }, { status: 400 });
  }

  try {
    if (!(await postIsPublic(postId))) {
      return NextResponse.json({ error: "Post not found" }, { status: 404 });
    }

    const auth = await requireUser();
    const viewerId = auth instanceof NextResponse ? null : auth.user.id;

    const [engagement, comments] = await Promise.all([
      getPostEngagement(postId, viewerId),
      getPostComments(postId),
    ]);

    return NextResponse.json({ engagement, comments, viewerId });
  } catch (error) {
    console.error("post comments error:", error);
    return NextResponse.json({ error: "Could not load comments" }, { status: 500 });
  }
}

export async function POST(request: NextRequest, context: Ctx) {
  const denied = await requirePageDataEnabled(request, "community");
  if (denied) return denied;

  const ip = getClientIp(request);
  if (!(await checkDurableRateLimit(`post-comment:${ip}`, 20, 10 * 60 * 1000))) {
    return NextResponse.json({ error: "Too many comments. Try again later." }, { status: 429 });
  }

  // Writing requires an account so a comment can always be attributed and its
  // author can manage it. The 401 body says so explicitly.
  const auth = await requireUser();
  if (auth instanceof NextResponse) return auth;
  const { user } = auth;

  const { id } = await context.params;
  const postId = Number(id);
  if (!Number.isInteger(postId) || postId <= 0) {
    return NextResponse.json({ error: "Invalid post" }, { status: 400 });
  }

  let body: { content?: unknown; parentId?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  const content = String(body.content ?? "").replace(/\r\n/g, "\n").trim();
  const parentIdRaw = body.parentId;

  if (content.length < 2) {
    return NextResponse.json({ error: "Comment is too short" }, { status: 400 });
  }
  if (content.length > 4_000) {
    return NextResponse.json({ error: "Comment is too long (max 4000 characters)" }, { status: 400 });
  }

  let parentId: number | null = null;
  if (parentIdRaw !== undefined && parentIdRaw !== null && parentIdRaw !== "") {
    parentId = Number(parentIdRaw);
    if (!Number.isInteger(parentId) || parentId <= 0) {
      return NextResponse.json({ error: "Invalid reply target" }, { status: 400 });
    }
  }

  try {
    if (!(await postIsPublic(postId))) {
      return NextResponse.json({ error: "Post not found" }, { status: 404 });
    }

    const db = getDb();

    if (parentId !== null) {
      // A reply must belong to the same post, and only one level of nesting is
      // stored so a thread cannot be driven arbitrarily deep.
      const parent = await db.execute(
        "SELECT id, parent_id FROM post_comments WHERE id = ? AND post_id = ? AND status = 'approved'",
        [parentId, postId]
      );
      const parentRow = parent.rows[0] as Record<string, unknown> | undefined;
      if (!parentRow) {
        return NextResponse.json({ error: "The comment you replied to no longer exists" }, { status: 404 });
      }
      if (parentRow.parent_id !== null && parentRow.parent_id !== undefined) {
        return NextResponse.json(
          { error: "Replies cannot be nested more than one level" },
          { status: 400 }
        );
      }
    }

    const result = await db.execute(
      "INSERT INTO post_comments (post_id, user_id, parent_id, content, status, created_at, updated_at) VALUES (?, ?, ?, ?, 'approved', datetime('now'), datetime('now'))",
      [postId, user.id, parentId, content]
    );

    // Queue for async classification; a queue failure never fails the comment.
    await safeEnqueueAutomationJob("comment", Number(result.lastInsertRowid), 5);

    const [engagement, comments] = await Promise.all([
      getPostEngagement(postId, user.id),
      getPostComments(postId),
    ]);

    return NextResponse.json(
      { id: Number(result.lastInsertRowid), engagement, comments },
      { status: 201 }
    );
  } catch (error) {
    console.error("post comment create error:", error);
    return NextResponse.json({ error: "Could not save your comment" }, { status: 500 });
  }
}