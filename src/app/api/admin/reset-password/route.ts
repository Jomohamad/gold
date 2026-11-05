import { NextRequest, NextResponse } from "next/server";
import { consumeProtectedToken } from "@/lib/protected-tokens";
import { changeModeratorPassword, findModeratorByEmail } from "@/lib/moderators";
import { recordSecurityEvent } from "@/lib/audit";
import { checkDurableRateLimit, getClientIp } from "@/lib/rate-limit";
import { validatePasswordStrength } from "@/lib/password";

export const dynamic = "force-dynamic";

const RESET_PURPOSE = "admin_password_reset";

/**
 * Consumes a one-time staff password-reset link.
 *
 * No session cookie is required: possession of the single-use token proves the
 * caller received the link from the Owner. The token is hashed in the database,
 * expires after 30 minutes, can be revoked, and is consumed atomically before
 * the password is changed. The owner account can never be the subject of one of
 * these links.
 */
export async function POST(request: NextRequest) {
  const ip = getClientIp(request);
  if (!(await checkDurableRateLimit(`admin-reset-consume:${ip}`, 10, 15 * 60 * 1000))) {
    return NextResponse.json({ error: "Too many attempts. Try again later." }, { status: 429 });
  }

  try {
    const body = await request.json().catch(() => ({}));
    const token = typeof body.token === "string" ? body.token : "";
    const newPassword = typeof body.newPassword === "string" ? body.newPassword : "";

    if (!token || !newPassword) {
      return NextResponse.json({ error: "Token and new password are required." }, { status: 400 });
    }

    // Validate strength BEFORE consuming the token, so a weak password does not
    // burn the owner-issued link.
    const strength = validatePasswordStrength(newPassword);
    if (!strength.ok) {
      return NextResponse.json({ error: strength.error }, { status: 400 });
    }

    const consumed = await consumeProtectedToken(token, RESET_PURPOSE);
    if (!consumed) {
      return NextResponse.json(
        { error: "This reset link is invalid, expired, or has already been used." },
        { status: 400 }
      );
    }

    const target = await findModeratorByEmail(consumed.subject);
    if (!target) {
      return NextResponse.json(
        { error: "This reset link is no longer valid." },
        { status: 400 }
      );
    }

    // The owner is environment-defined and has no moderator row; this is a
    // defensive second check in case a legacy row ever carried that address.
    if (
      process.env.ADMIN_EMAIL &&
      target.email.toLowerCase() === process.env.ADMIN_EMAIL.trim().toLowerCase()
    ) {
      return NextResponse.json(
        { error: "This reset link cannot be used for the owner account." },
        { status: 400 }
      );
    }

    const changed = await changeModeratorPassword(target.email, target.email, newPassword);
    if (!changed.ok) {
      return NextResponse.json({ error: changed.error }, { status: 400 });
    }

    await recordSecurityEvent({
      eventType: "staff_password_reset_completed",
      actor: target.email,
      role: target.role,
      ip,
      userAgent: request.headers.get("user-agent") ?? "",
      success: true,
      target: target.public_id,
      metadata: { method: "one_time_link", token_id: consumed.id },
    });

    return NextResponse.json({
      message: "Password updated. All previous sessions for this account were signed out.",
    });
  } catch (error) {
    console.error("admin reset-password error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
