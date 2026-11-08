import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getCurrentUser } from "@/lib/user-auth";
import { authenticate } from "@/lib/admin-auth";
import { getPostEngagement, getPostComments } from "@/lib/community-engagement";
import { requirePageDataEnabled } from "@/lib/page-guard";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ commentId: string }> };

/**
 * Who may change a comment.
 *
 * The author may edit or delete their own comment. An authenticated admin may
 * moderate any comment only when the account actually holds the `community`
 * permission (the OWNER always does); mere authentication is not authorisation.
 * This is decided on the server from the signed session cookie and the stored
 * `user_id`, never from anything the client sends, so hiding the buttons in the
 * UI is never the protection.
 */
async function resolveAuthorizer(
  request: NextRequest,
  commentId: number
): Promise<
  | { allowed: true; asAdmin: boolean }
  | { allowed: false; response: NextResponse }
> {
  const db = getDb();
  const row = await db.execute(
    "SELECT post_id, user_id FROM post_comments WHERE id = ?",
    [commentId]
  );
  const comment = row.rows[0] as Record<string, unknown> | undefined;
  if (!comment) {
    return { allowed: false, response: NextResponse.json({ error: "Comment not found" }, { status: 404 }) };
  }

  // Admin authority is verified independently of member authority, and the
  // session must carry the community permission. A moderator without it can
  // still own the comment as a member, so fall through to the owner check.
  const adminAuth = await authenticate(request);
  const isAdmin = !(adminAuth instanceof NextResponse);
  if (isAdmin && adminAuth.permissions.has("community")) {
    return { allowed: true, asAdmin: true };
  }

  const user = await getCurrentUser();
  if (user) {
    if (Number(comment.user_id) === user.id) {
      return { allowed: true, asAdmin: false };
    }
    // Signed in, but neither the author nor an authorised moderator: 403, not
    // 401, so the client can tell "not allowed" apart from "please sign in".
    return {
      allowed: false,
      response: NextResponse.json({ error: "You cannot change this comment" }, { status: 403 }),
    };
  }

  // An authenticated admin that lacks the community permission is forbidden,
  // not anonymous.
  if (isAdmin) {
    return {
      allowed: false,
      response: NextResponse.json(
        { error: "You do not have permission to moderate comments" },
        { status: 403 }
      ),
    };
  }

  return {
    allowed: false,
    response: NextResponse.json({ error: "Sign in required" }, { status: 401 }),
  };
}

/** Edit a comment's text. The author only; admins moderate via the admin API. */
export async function PATCH(request: NextRequest, context: Ctx) {
  const denied = await requirePageDataEnabled(request, "community");
  if (denied) return denied;

  const { commentId: raw } = await context.params;
  const commentId = Number(raw);
  if (!Number.isInteger(commentId) || commentId <= 0) {
    return NextResponse.json({ error: "Invalid comment" }, { status: 400 });
  }

  const auth = await resolveAuthorizer(request, commentId);
  if (!auth.allowed) return auth.response;
  if (auth.asAdmin) {
    return NextResponse.json(
      { error: "Admins should moderate comments from the moderation screen" },
      { status: 403 }
    );
  }

  let body: { content?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  const content = String(body.content ?? "").replace(/\r\n/g, "\n").trim();
  if (content.length < 2) {
    return NextResponse.json({ error: "Comment is too short" }, { status: 400 });
  }
  if (content.length > 4_000) {
    return NextResponse.json({ error: "Comment is too long (max 4000 characters)" }, { status: 400 });
  }

  try {
    const db = getDb();
    await db.execute(
      "UPDATE post_comments SET content = ?, updated_at = datetime('now') WHERE id = ?",
      [content, commentId]
    );

    const row = await db.execute("SELECT post_id FROM post_comments WHERE id = ?", [commentId]);
    const postId = Number(
      (row.rows[0] as Record<string, unknown> | undefined)?.post_id ?? 0
    );
    const [engagement, comments] = await Promise.all([
      getPostEngagement(postId, null),
      getPostComments(postId),
    ]);
    return NextResponse.json({ engagement, comments });
  } catch (error) {
    console.error("comment update error:", error);
    return NextResponse.json({ error: "Could not save your comment" }, { status: 500 });
  }
}

/**
 * Delete a comment. The author's own comment and, when signed in as admin, any
 * comment. Replies are removed with their parent via the cascade.
 */
export async function DELETE(request: NextRequest, context: Ctx) {
  const denied = await requirePageDataEnabled(request, "community");
  if (denied) return denied;

  const { commentId: raw } = await context.params;
  const commentId = Number(raw);
  if (!Number.isInteger(commentId) || commentId <= 0) {
    return NextResponse.json({ error: "Invalid comment" }, { status: 400 });
  }

  const auth = await resolveAuthorizer(request, commentId);
  if (!auth.allowed) return auth.response;

  try {
    const db = getDb();
    const row = await db.execute("SELECT post_id FROM post_comments WHERE id = ?", [commentId]);
    const postId = Number(
      (row.rows[0] as Record<string, unknown> | undefined)?.post_id ?? 0
    );

    await db.execute("DELETE FROM post_comments WHERE id = ?", [commentId]);
    // Replies to a deleted comment must not linger on their own.
    await db.execute("DELETE FROM post_comments WHERE parent_id = ?", [commentId]);

    const [engagement, comments] = await Promise.all([
      getPostEngagement(postId, null),
      getPostComments(postId),
    ]);
    return NextResponse.json({ engagement, comments });
  } catch (error) {
    console.error("comment delete error:", error);
    return NextResponse.json({ error: "Could not delete your comment" }, { status: 500 });
  }
}