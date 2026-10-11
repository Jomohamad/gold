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
  USER_PASSWORD_MAX,
} from "@/lib/user-auth";

export const dynamic = "force-dynamic";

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

  let body: {
    name?: unknown;
    email?: unknown;
    current_password?: unknown;
    new_password?: unknown;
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
    await db.execute(
      "UPDATE users SET name = ?, email = ?, password_hash = ?, updated_at = datetime('now') WHERE id = ?",
      [
        nextName,
        nextEmail,
        passwordChanging ? hashPassword(newPassword) : storedHash,
        user.id,
      ]
    );
  } catch (error) {
    if (isUniqueViolation(error)) {
      return NextResponse.json({ error: "This email is already registered" }, { status: 409 });
    }
    console.error("profile update error:", error);
    return NextResponse.json({ error: "Could not save your profile" }, { status: 500 });
  }

  const updated = await findUserById(user.id);
  return NextResponse.json({ user: updated });
}