import { NextRequest, NextResponse } from "next/server";
import { authenticate, ensureDbInit } from "@/lib/admin-auth";
import { checkAdminCredentials, createModeratorPasswordRequest, updateAdminPassword } from "@/lib/auth";
import { checkDurableRateLimit, getClientIp } from "@/lib/rate-limit";
import { PASSWORD_MIN_LENGTH, validatePasswordStrength } from "@/lib/password";

export async function POST(request: NextRequest) {
  // The Owner changes their own password directly (they are the approver). A
  // delegated admin (moderator) does not: their request is queued for owner
  // approval, and only an approved request rotates that moderator's nonce, so
  // one account changing its password never signs the others out.
  const auth = await authenticate(request);
  if (auth instanceof NextResponse) return auth;

  try {
    await ensureDbInit();

    const ip = getClientIp(request);
    if (!(await checkDurableRateLimit(`change-password-ip:${ip}`, 5, 15 * 60 * 1000))) {
      return NextResponse.json(
        { error: "Too many attempts. Try again later." },
        { status: 429 }
      );
    }
    if (
      !(await checkDurableRateLimit(`change-password-account:${auth.email}`, 10, 15 * 60 * 1000))
    ) {
      return NextResponse.json(
        { error: "Too many attempts. Try again later." },
        { status: 429 }
      );
    }

    const origin = request.headers.get("origin");
    const host = request.headers.get("host");
    if (origin && host && !origin.replace(/^https?:\/\//, "").split(/[/:]/)[0].includes(host.split(":")[0])) {
      return NextResponse.json({ error: "Invalid request origin" }, { status: 403 });
    }

    const { currentPassword, newPassword } = await request.json();

    if (!currentPassword || !newPassword) {
      return NextResponse.json({ error: "Current and new password required" }, { status: 400 });
    }

    if (!validatePasswordStrength(newPassword).ok) {
      return NextResponse.json(
        { error: `New password must be at least ${PASSWORD_MIN_LENGTH} characters and include letters and numbers.` },
        { status: 400 }
      );
    }

    const { email, role } = auth;

    if (!(await checkAdminCredentials(email, currentPassword))) {
      return NextResponse.json({ error: "Invalid current password" }, { status: 401 });
    }

    if (currentPassword === newPassword) {
      return NextResponse.json(
        { error: "New password must be different from the current password." },
        { status: 400 }
      );
    }

    // The target is always the authenticated account itself: the actor email
    // comes from the verified session, never from the request body, and the
    // library functions re-check the actor's role server-side so a moderator
    // can never steer this endpoint at the owner or another colleague.
    //
    // - Owner: the password changes immediately (the owner is the approver).
    // - Moderator (a delegated admin): the change becomes a PENDING request that
    //   the owner must approve before it takes effect. The live password is not
    //   touched here.
    if (role === "moderator") {
      const requested = await createModeratorPasswordRequest(email, newPassword);
      if (!requested.ok) {
        return NextResponse.json({ error: requested.error }, { status: 400 });
      }
      return NextResponse.json({ pending: true });
    }

    const changed = await updateAdminPassword(email, newPassword);
    if (!changed.ok) {
      return NextResponse.json({ error: changed.error }, { status: 403 });
    }

    return NextResponse.json({
      message:
        "Password updated successfully. Your previous sessions have been signed out. Please sign in again with the new password.",
    });
  } catch (error) {
    console.error("admin change-password error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}