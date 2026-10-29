import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { hashPassword, verifyPassword, validatePasswordStrength } from "@/lib/password";
import { breachErrorForPassword } from "@/lib/breach-check";
import {
  requireUser,
  sanitizeUserName,
  normalizeEmail,
  isValidEmail,
  emailIsTaken,
  isUniqueViolation,
  findUserById,
  generateUserToken,
  getUserSessionVersion,
  USER_COOKIE,
  userCookieOptions,
  USER_PASSWORD_MAX,
} from "@/lib/user-auth";
import { checkDurableRateLimit, getClientIp } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const WINDOW_MS = 15 * 60 * 1000;

/** ~300 KB of base64 text, which is roughly a 220 KB image. */
const AVATAR_MAX_LENGTH = 300_000;
const AVATAR_DATA_URL_RE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/;

/**
 * Accepts only a small raster image data URL produced by the client resizer.
 * SVG is deliberately excluded: it can carry script and would run from a data
 * URL. An empty string is valid and means "fall back to the initials avatar".
 */
function validateAvatar(
  input: unknown
): { ok: true; value: string } | { ok: false; error: string } {
  if (input === null || input === undefined) return { ok: true, value: "" };
  if (typeof input !== "string") return { ok: false, error: "Invalid avatar" };
  const value = input.trim();
  if (!value) return { ok: true, value: "" };
  if (value.length > AVATAR_MAX_LENGTH) {
    return { ok: false, error: "Avatar is too large (maximum 300 KB)." };
  }
  if (!AVATAR_DATA_URL_RE.test(value)) {
    return { ok: false, error: "Avatar must be a PNG, JPEG or WebP image." };
  }
  return { ok: true, value };
}

/** Returns the signed-in member's own profile. No hash, ever. */
export async function GET() {
  const auth = await requireUser();
  if (auth instanceof NextResponse) return auth;
  return NextResponse.json({ user: auth.user });
}

/**
 * Updates the signed-in member's own profile.
 *
 * Only the fields the visitor supplied are touched, the account is re-read from
 * the signed session cookie, and every sensitive change (email or password)
 * requires the current password. A member can therefore only ever edit their own
 * row.
 */
export async function PATCH(request: NextRequest) {
  const auth = await requireUser();
  if (auth instanceof NextResponse) return auth;
  const { user } = auth;

  // Throttle sensitive edits per account and per IP so the current-password
  // check cannot be brute-forced. Durable, so the limit holds across instances.
  const ip = getClientIp(request);
  if (
    !(await checkDurableRateLimit(`user-profile:${user.id}`, 20, WINDOW_MS)) ||
    !(await checkDurableRateLimit(`user-profile-ip:${ip}`, 40, WINDOW_MS))
  ) {
    return NextResponse.json(
      { error: "Too many attempts. Please try again later." },
      { status: 429 }
    );
  }

  let body: {
    name?: unknown;
    email?: unknown;
    current_password?: unknown;
    new_password?: unknown;
    avatar_url?: unknown;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  const nextName = body.name === undefined ? user.name : sanitizeUserName(String(body.name));
  const nextEmail =
    body.email === undefined ? user.email : normalizeEmail(String(body.email));
  const currentPassword =
    typeof body.current_password === "string" ? body.current_password : "";
  const newPassword = typeof body.new_password === "string" ? body.new_password : "";

  let nextAvatar = user.avatar_url;
  if (body.avatar_url !== undefined) {
    const avatar = validateAvatar(body.avatar_url);
    if (!avatar.ok) {
      return NextResponse.json({ error: avatar.error }, { status: 400 });
    }
    nextAvatar = avatar.value;
  }

  if (nextName.length < 2) {
    return NextResponse.json({ error: "Name is too short" }, { status: 400 });
  }
  if (body.email !== undefined && !isValidEmail(nextEmail)) {
    return NextResponse.json({ error: "Invalid email address" }, { status: 400 });
  }

  const emailChanging = nextEmail !== user.email;
  const passwordChanging = newPassword.length > 0;

  // Reading the stored hash is the only way to confirm the caller owns the
  // account, and it never leaves the server.
  const db = getDb();
  const current = await db.execute(
    "SELECT password_hash FROM users WHERE id = ? AND is_active = 1",
    [user.id]
  );
  const currentRow = current.rows[0] as Record<string, unknown> | undefined;
  const storedHash = String(currentRow?.password_hash ?? "");
  if (!storedHash) {
    return NextResponse.json({ error: "Account not found" }, { status: 404 });
  }

  if ((emailChanging || passwordChanging) && !verifyPassword(currentPassword, storedHash)) {
    return NextResponse.json(
      { error: "Current password is incorrect" },
      { status: 403 }
    );
  }

  if (passwordChanging) {
    if (newPassword.length > USER_PASSWORD_MAX) {
      return NextResponse.json({ error: "Password is too long" }, { status: 400 });
    }
    const strength = validatePasswordStrength(newPassword);
    if (!strength.ok) {
      return NextResponse.json({ error: strength.error ?? "Weak password" }, { status: 400 });
    }
    const breachError = await breachErrorForPassword(newPassword);
    if (breachError) {
      return NextResponse.json({ error: breachError }, { status: 400 });
    }
  }

  if (emailChanging && (await emailIsTaken(nextEmail, user.id))) {
    return NextResponse.json({ error: "This email is already registered" }, { status: 409 });
  }

  try {
    // One atomic batch: the profile change, the optional session-generation
    // bump (password change invalidates other sessions), and the MFA re-key.
    // Either all of it commits or none of it does.
    const statements: Array<{ sql: string; args: Array<string | number> }> = [];

    if (passwordChanging) {
      statements.push({
        sql: `UPDATE users
              SET name = ?, email = ?, password_hash = ?, avatar_url = ?, updated_at = datetime('now'),
                  session_version = session_version + 1
              WHERE id = ?`,
        args: [nextName, nextEmail, hashPassword(newPassword), nextAvatar, user.id],
      });
    } else {
      statements.push({
        sql: "UPDATE users SET name = ?, email = ?, password_hash = ?, avatar_url = ?, updated_at = datetime('now') WHERE id = ?",
        args: [nextName, nextEmail, storedHash, nextAvatar, user.id],
      });
    }

    if (emailChanging) {
      // MFA secrets, recovery codes and pending challenges are keyed by the
      // account email. Re-key them to the new address so changing the email
      // never silently drops (or bypasses) an enabled second factor.
      for (const table of ["mfa_secrets", "mfa_recovery_codes", "mfa_challenges"]) {
        statements.push({
          sql: `UPDATE ${table} SET account_email = ? WHERE account_type = 'user' AND account_email = ?`,
          args: [nextEmail, user.email],
        });
      }
    }

    await db.batch(statements, "write");
  } catch (error) {
    if (isUniqueViolation(error)) {
      return NextResponse.json({ error: "This email is already registered" }, { status: 409 });
    }
    console.error("profile update error:", error);
    return NextResponse.json({ error: "Could not save your profile" }, { status: 500 });
  }

  const updated = await findUserById(user.id);
  const response = NextResponse.json({ user: updated });

  // Hand this device a token carrying the new generation, so the member stays
  // signed in here while every other device's older token stops resolving.
  if (passwordChanging) {
    const version = await getUserSessionVersion(user.id);
    response.cookies.set(USER_COOKIE, generateUserToken(user.id, version), userCookieOptions());
  }

  return response;
}