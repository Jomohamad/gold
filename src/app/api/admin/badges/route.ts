import { NextRequest, NextResponse } from "next/server";
import { authenticate, ensureDbInit } from "@/lib/admin-auth";
import { getDb } from "@/lib/db";
import { permissionSatisfied, type PermissionKey } from "@/lib/admin-permissions";

export const dynamic = "force-dynamic";

/** Badge keys returned to the sidebar, one per reviewable section. */
export type BadgeKey = "accessLog" | "community" | "suggestions" | "contact";

const REVIEW_SCOPES: Record<string, { scope: string; permission: PermissionKey }> = {
  // Badge key → (review-state scope row, permission needed to see the badge).
  accessLog: { scope: "access_log", permission: "securityLog" },
};

/**
 * Sidebar notification counts.
 *
 * Every count is returned only when the signed-in admin holds the permission
 * for that section (the owner holds everything), so a moderator never learns
 * that an unread section exists. Counts are read on demand and reading never
 * changes state: the access-log cursor only moves through an explicit POST.
 */
export async function GET(request: NextRequest) {
  const session = await authenticate(request);
  if (session instanceof NextResponse) return session;

  try {
    await ensureDbInit();
    const db = getDb();

    const can = (permission: PermissionKey) =>
      session.role === "owner" || permissionSatisfied(session.permissions, permission);

    const badges: Partial<Record<BadgeKey, number>> = {};

    if (can("securityLog")) {
      // Sign-ins that happened after this admin's last explicit review.
      const cursorResult = await db.execute(
        "SELECT last_seen_id FROM admin_review_state WHERE admin_email = ? AND scope = ?",
        [session.email, REVIEW_SCOPES.accessLog.scope]
      );
      const lastSeenId = Number(
        (cursorResult.rows[0] as { last_seen_id?: unknown } | undefined)?.last_seen_id ?? 0
      );
      const countResult = await db.execute(
        `SELECT COUNT(*) AS c FROM security_audit_log
          WHERE event_type = 'admin_login' AND success = 1 AND id > ?`,
        [lastSeenId]
      );
      badges.accessLog = Number(
        (countResult.rows[0] as { c?: unknown } | undefined)?.c ?? 0
      );
    }

    if (can("community")) {
      // Posts waiting for moderation.
      const result = await db.execute(
        "SELECT COUNT(*) AS c FROM community_posts WHERE status = 'pending'"
      );
      badges.community = Number((result.rows[0] as { c?: unknown } | undefined)?.c ?? 0);
    }

    if (can("suggestions")) {
      // 'new' doubles as the unread state of the suggestions inbox.
      const result = await db.execute(
        "SELECT COUNT(*) AS c FROM suggestions WHERE status = 'new'"
      );
      badges.suggestions = Number((result.rows[0] as { c?: unknown } | undefined)?.c ?? 0);
    }

    if (can("contact")) {
      // Shared inbox unread flag (marking read is an explicit team action).
      const result = await db.execute(
        "SELECT COUNT(*) AS c FROM contact_messages WHERE is_read = 0"
      );
      badges.contact = Number((result.rows[0] as { c?: unknown } | undefined)?.c ?? 0);
    }

    return NextResponse.json(badges, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error("admin badges GET error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

/**
 * Marks one badge scope as reviewed for THIS admin (per-admin cursor).
 * The only supported scope today is `accessLog`: it advances the cursor to
 * the newest successful sign-in so the count drops to zero until a new one
 * arrives. Never called implicitly — only from an explicit user action.
 */
export async function POST(request: NextRequest) {
  const session = await authenticate(request);
  if (session instanceof NextResponse) return session;

  const body = await request.json().catch(() => null);
  const key = String((body as { scope?: unknown } | null)?.scope ?? "");
  const review = REVIEW_SCOPES[key];
  if (!review) {
    return NextResponse.json({ error: "Unknown badge scope" }, { status: 400 });
  }
  if (session.role !== "owner" && !permissionSatisfied(session.permissions, review.permission)) {
    return NextResponse.json(
      { error: "You do not have permission to perform this action" },
      { status: 403 }
    );
  }

  try {
    await ensureDbInit();
    const db = getDb();
    // Cursor = the newest successful sign-in id at this moment; older rows
    // (including ones still on screen) never re-light the badge.
    const maxResult = await db.execute(
      `SELECT COALESCE(MAX(id), 0) AS m FROM security_audit_log
        WHERE event_type = 'admin_login' AND success = 1`
    );
    const lastSeenId = Number(
      (maxResult.rows[0] as { m?: unknown } | undefined)?.m ?? 0
    );
    await db.execute(
      `INSERT INTO admin_review_state (admin_email, scope, last_seen_id, reviewed_at)
       VALUES (?, ?, ?, datetime('now'))
       ON CONFLICT(admin_email, scope) DO UPDATE SET
         last_seen_id = excluded.last_seen_id,
         reviewed_at = excluded.reviewed_at`,
      [session.email, review.scope, lastSeenId]
    );
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("admin badges POST error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
