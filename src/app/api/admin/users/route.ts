import { NextRequest, NextResponse } from "next/server";
import {
  ensureDbInit,
  requirePermission,
  requirePermissionSession,
} from "@/lib/admin-auth";
import { getDb } from "@/lib/db";
import { recordSecurityEvent } from "@/lib/audit";
import { getClientIp } from "@/lib/rate-limit";

/**
 * Member (site user) management - requires the `users` permission.
 *
 * All state changes are server-side. Users are never destroyed: "delete" is a
 * soft delete that keeps foreign keys (forum posts, comments) intact while
 * freeing the address. Suspensions can carry an expiry so they auto-lift.
 */
interface UserListRow {
  id: number;
  name: string;
  email: string;
  is_active: number;
  status: string;
  suspension_reason: string;
  suspension_expires_at: string | null;
  last_login_at: string | null;
  created_at: string;
  posts: number;
  comments: number;
  likes: number;
}

const USER_STATUSES = ["active", "suspended", "disabled", "deleted"] as const;

async function listUsers(q: string, status: string): Promise<UserListRow[]> {
  const db = getDb();
  const clauses: string[] = [];
  const args: Array<string | number> = [];

  if (q) {
    const pattern = `%${q.trim()}%`;
    clauses.push("(u.name LIKE ? OR u.email LIKE ?)");
    args.push(pattern, pattern);
  }

  if (status !== "all" && (USER_STATUSES as readonly string[]).includes(status)) {
    clauses.push("u.status = ?");
    args.push(status);
  }

  const where = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
  const result = await db.execute(
    `SELECT u.id, u.name, u.email, u.is_active, u.status, u.suspension_reason,
            u.suspension_expires_at, u.last_login_at, u.created_at,
            (SELECT COUNT(*) FROM community_posts p WHERE p.user_id = u.id) AS posts,
            (SELECT COUNT(*) FROM post_comments c WHERE c.user_id = u.id) AS comments,
            (SELECT COUNT(*) FROM post_likes l WHERE l.user_id = u.id) AS likes
     FROM users u
     ${where}
     ORDER BY u.created_at DESC
     LIMIT 500`,
    args as never[]
  );

  return (result.rows as Record<string, unknown>[]).map((row) => ({
    id: Number(row.id),
    name: String(row.name ?? ""),
    email: String(row.email ?? ""),
    is_active: Number(row.is_active ?? 0),
    status: String(row.status ?? "active"),
    suspension_reason: String(row.suspension_reason ?? ""),
    suspension_expires_at: row.suspension_expires_at ? String(row.suspension_expires_at) : null,
    last_login_at: row.last_login_at ? String(row.last_login_at) : null,
    created_at: String(row.created_at ?? ""),
    posts: Number(row.posts ?? 0),
    comments: Number(row.comments ?? 0),
    likes: Number(row.likes ?? 0),
  }));
}

export async function GET(request: NextRequest) {
  const authError = await requirePermission(request, "users:read");
  if (authError) return authError;

  try {
    await ensureDbInit();
    const q = request.nextUrl.searchParams.get("q") ?? "";
    const status = request.nextUrl.searchParams.get("status") ?? "all";
    const users = await listUsers(q, status);
    return NextResponse.json({ users });
  } catch (error) {
    console.error("admin users GET error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

type UserAction = "activate" | "suspend" | "disable" | "delete";

export async function PATCH(request: NextRequest) {
  const auth = await requirePermissionSession(request, "users:write");
  if (auth instanceof NextResponse) return auth;

  try {
    await ensureDbInit();
    const db = getDb();

    const body = await request.json();
    const id = Number(body.id);
    const action = String(body.action ?? "") as UserAction;
    if (!Number.isInteger(id) || id <= 0) {
      return NextResponse.json({ error: "Invalid user id" }, { status: 400 });
    }
    if (!["activate", "suspend", "disable", "delete"].includes(action)) {
      return NextResponse.json({ error: "Invalid action" }, { status: 400 });
    }

    const exists = await db.execute("SELECT id, name FROM users WHERE id = ?", [id]);
    if (exists.rows.length === 0) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    const reason = String(body.reason ?? "").slice(0, 500);
    const expiresAtInput = body.expiresAt;
    let expiresAt: string | null = null;

    if (action === "suspend") {
      if (expiresAtInput === undefined || expiresAtInput === null || expiresAtInput === "") {
        // Permanent suspension: no expiry.
        expiresAt = null;
      } else {
        const time = new Date(String(expiresAtInput)).getTime();
        if (Number.isNaN(time)) {
          return NextResponse.json({ error: "Invalid suspension expiry" }, { status: 400 });
        }
        expiresAt = new Date(time).toISOString();
      }
    }

    if (action === "activate") {
      await db.execute(
        `UPDATE users
         SET status = 'active', is_active = 1, suspension_reason = '',
             suspension_expires_at = NULL, updated_at = datetime('now')
         WHERE id = ?`,
        [id] as never[]
      );
    } else if (action === "suspend") {
      await db.execute(
        `UPDATE users
         SET status = 'suspended', is_active = 1, suspension_reason = ?,
             suspension_expires_at = ?, updated_at = datetime('now')
         WHERE id = ?`,
        [reason, expiresAt, id] as never[]
      );
    } else if (action === "disable") {
      await db.execute(
        `UPDATE users
         SET status = 'disabled', is_active = 0, suspension_reason = ?,
             suspension_expires_at = NULL, updated_at = datetime('now')
         WHERE id = ?`,
        [reason, id] as never[]
      );
    } else if (action === "delete") {
      // Soft delete: status `deleted` blocks the account and keeps all foreign
      // keys, while the rewritten address frees it for re-registration.
      await db.execute(
        `UPDATE users
         SET status = 'deleted', is_active = 0, suspension_reason = ?,
             suspension_expires_at = NULL,
             email = 'deleted-' || id || '@invalid.local',
             name = name || ' (removed)',
             updated_at = datetime('now')
         WHERE id = ?`,
        [reason, id] as never[]
      );
    }

    await recordSecurityEvent({
      eventType: `member_account_${action}`,
      actor: auth.email,
      role: auth.role,
      ip: getClientIp(request),
      userAgent: request.headers.get("user-agent") ?? "",
      success: true,
      target: String(id),
      metadata: {
        action,
        reason: reason.slice(0, 200),
        suspension_expires_at: expiresAt,
      },
    });

    return NextResponse.json({ message: "User updated" });
  } catch (error) {
    console.error("admin users PATCH error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
