import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/user-auth";
import { checkDurableRateLimit, getClientIp } from "@/lib/rate-limit";
import { getDb } from "@/lib/db";
import { postIsPublic, togglePostLike, countLikes } from "@/lib/community-engagement";
import { requirePageDataEnabled } from "@/lib/page-guard";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/**
 * Toggles the signed-in member's like on a post.
 *
 * Registration is required for liking, and the response makes that explicit
 * instead of failing silently. One like per account per post is enforced by a
 * unique index, so the counter can never be inflated by repeating the request.
 */
export async function POST(request: NextRequest, context: Ctx) {
  const denied = await requirePageDataEnabled(request, "community");
  if (denied) return denied;

  const ip = getClientIp(request);
  if (!(await checkDurableRateLimit(`post-like:${ip}`, 60, 60 * 1000))) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }

  const auth = await requireUser();
  if (auth instanceof NextResponse) return auth;
  const { user } = auth;

  const { id } = await context.params;
  const postId = Number(id);
  if (!Number.isInteger(postId) || postId <= 0) {
    return NextResponse.json({ error: "Invalid post" }, { status: 400 });
  }

  try {
    if (!(await postIsPublic(postId))) {
      return NextResponse.json({ error: "Post not found" }, { status: 404 });
    }

    const { liked, likes } = await togglePostLike(postId, user.id);
    return NextResponse.json({ liked, likes });
  } catch (error) {
    console.error("post like error:", error);
    return NextResponse.json({ error: "Could not save your like" }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest, context: Ctx) {
  const denied = await requirePageDataEnabled(request, "community");
  if (denied) return denied;

  const auth = await requireUser();
  if (auth instanceof NextResponse) return auth;
  const { user } = auth;

  const { id } = await context.params;
  const postId = Number(id);
  if (!Number.isInteger(postId) || postId <= 0) {
    return NextResponse.json({ error: "Invalid post" }, { status: 400 });
  }

  try {
    // Match the POST path: a hidden or non-public post must behave as if it
    // does not exist, so unliking cannot confirm private content.
    if (!(await postIsPublic(postId))) {
      return NextResponse.json({ error: "Post not found" }, { status: 404 });
    }

    const db = getDb();
    await db.execute("DELETE FROM post_likes WHERE post_id = ? AND user_id = ?", [postId, user.id]);
    return NextResponse.json({ liked: false, likes: await countLikes(postId) });
  } catch (error) {
    console.error("post unlike error:", error);
    return NextResponse.json({ error: "Could not remove your like" }, { status: 500 });
  }
}