import { NextRequest, NextResponse } from "next/server";
import { ensureDbInit, requireOwnerSession } from "@/lib/admin-auth";
import {
  findModeratorById,
  findModeratorByPublicId,
  type ModeratorRow,
} from "@/lib/moderators";
import { createProtectedToken } from "@/lib/protected-tokens";
import { recordSecurityEvent } from "@/lib/audit";
import { checkDurableRateLimit, getClientIp } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/**
 * Creates a single-use password-reset link for a staff account - OWNER ONLY.
 *
 * Only the SHA-256 hash of the token is stored; the full link is returned once
 * and expires after 30 minutes. The link points at the ordinary admin route and
 * does not contain a password, session token or account id.
 */
export async function POST(request: NextRequest) {
  const auth = await requireOwnerSession(request);
  if (auth instanceof NextResponse) return auth;

  const ip = getClientIp(request);
  if (!(await checkDurableRateLimit(`staff-reset-link:${auth.email}`, 20, 15 * 60 * 1000))) {
    return NextResponse.json({ error: "Too many requests. Try again later." }, { status: 429 });
  }

  try {
    await ensureDbInit();
    const body = await request.json().catch(() => ({}));

    let target: ModeratorRow | null = null;
    if (typeof body.public_id === "string" && body.public_id.trim()) {
      target = await findModeratorByPublicId(body.public_id);
    } else {
      const id = Number(body.id);
      if (Number.isInteger(id) && id > 0) target = await findModeratorById(id);
    }
    if (!target) {
      return NextResponse.json({ error: "Staff account not found" }, { status: 404 });
    }
    if (
      process.env.ADMIN_EMAIL &&
      target.email.toLowerCase() === process.env.ADMIN_EMAIL.trim().toLowerCase()
    ) {
      return NextResponse.json(
        { error: "The owner account cannot use this reset-link path." },
        { status: 400 }
      );
    }

    const created = await createProtectedToken({
      purpose: "admin_password_reset",
      subject: target.email,
      ttlMs: 30 * 60 * 1000,
      createdBy: auth.email,
      metadata: { public_id: target.public_id },
    });

    const configuredOrigin = (process.env.NEXT_PUBLIC_SITE_URL || "").replace(/\/+$/, "");
    const origin = configuredOrigin || request.nextUrl.origin;
    const link = `${origin}/reset-password?token=${encodeURIComponent(created.token)}`;

    await recordSecurityEvent({
      eventType: "staff_reset_link_created",
      actor: auth.email,
      role: auth.role,
      ip,
      userAgent: request.headers.get("user-agent") ?? "",
      success: true,
      target: target.public_id,
      metadata: {
        target_email: target.email,
        token_id: created.id,
        expires_at: new Date(created.expiresAt).toISOString(),
      },
    });

    return NextResponse.json({
      link,
      token_id: created.id,
      expires_at: created.expiresAt,
    });
  } catch (error) {
    console.error("admin moderators reset-link error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
