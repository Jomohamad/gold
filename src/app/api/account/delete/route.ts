import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { requireUser, USER_COOKIE } from "@/lib/user-auth";
import { hashPassword, verifyPassword } from "@/lib/password";
import { checkDurableRateLimit, getClientIp } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const DeleteSchema = z.object({
  password: z.string().min(1).max(200),
});

/**
 * Soft-deletes the signed-in member's account after confirming the password.
 *
 * "Soft" is deliberate: the account row stays so forum posts keep their foreign
 * keys and the community does not lose threads. The row is anonymised, the
 * session generation is bumped (signing out every device), and personal
 * preferences, saved items, notifications and push subscriptions are removed.
 */
export async function POST(request: NextRequest) {
  const auth = await requireUser();
  if (auth instanceof NextResponse) return auth;
  const { user } = auth;

  const ip = getClientIp(request);
  if (
    !(await checkDurableRateLimit(`account-delete:${user.id}`, 5, 15 * 60_000)) ||
    !(await checkDurableRateLimit(`account-delete-ip:${ip}`, 10, 15 * 60_000))
  ) {
    return NextResponse.json({ error: "Too many attempts. Try again later." }, { status: 429 });
  }

  const body = await request.json().catch(() => null);
  const parsed = DeleteSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Enter your password to confirm deletion" }, { status: 400 });
  }

  const db = getDb();
  const current = await db.execute(
    "SELECT password_hash FROM users WHERE id = ? AND is_active = 1",
    [user.id]
  );
  const storedHash = String(
    (current.rows[0] as Record<string, unknown> | undefined)?.password_hash ?? ""
  );
  if (!storedHash || !verifyPassword(parsed.data.password, storedHash)) {
    return NextResponse.json({ error: "Password is incorrect" }, { status: 403 });
  }

  // Random, unguessable replacement hash: the old password can no longer be
  // used even if a stale session somehow survived the version bump.
  const replacementHash = hashPassword(
    `${user.id}-${Date.now()}-${Math.random().toString(36).slice(2)}-deleted`
  );
  const anonymisedEmail = `deleted-${user.id}@deleted.invalid`;

  try {
    await db.batch(
      [
        {
          sql: `UPDATE users
                SET name = 'Deleted member', email = ?, password_hash = ?, avatar_url = '',
                    is_active = 0, status = 'deleted', suspension_reason = 'Account deleted by member',
                    session_version = session_version + 1, updated_at = datetime('now')
                WHERE id = ?`,
          args: [anonymisedEmail, replacementHash, user.id],
        },
        { sql: "DELETE FROM mfa_secrets WHERE account_type = 'user' AND account_email = ?", args: [user.email] },
        { sql: "DELETE FROM mfa_recovery_codes WHERE account_type = 'user' AND account_email = ?", args: [user.email] },
        { sql: "DELETE FROM mfa_challenges WHERE account_type = 'user' AND account_email = ?", args: [user.email] },
        { sql: "DELETE FROM user_preferences WHERE user_id = ?", args: [user.id] },
        { sql: "DELETE FROM user_avatars WHERE user_id = ?", args: [user.id] },
        { sql: "DELETE FROM user_saved_items WHERE user_id = ?", args: [user.id] },
        { sql: "DELETE FROM user_notifications WHERE user_id = ?", args: [user.id] },
        { sql: "DELETE FROM push_subscriptions WHERE user_id = ?", args: [user.id] },
        { sql: "DELETE FROM user_notification_reads WHERE reader_key = ?", args: [`user:${user.id}`] },
      ],
      "write"
    );
  } catch (error) {
    console.error("account deletion error:", error);
    return NextResponse.json({ error: "Could not delete your account" }, { status: 500 });
  }

  const response = NextResponse.json({ ok: true });
  response.cookies.set(USER_COOKIE, "", { ...cookieClearOptions(), maxAge: 0 });
  return response;
}

function cookieClearOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
  };
}
