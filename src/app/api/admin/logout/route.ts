import { NextRequest, NextResponse } from "next/server";
import { ADMIN_COOKIE_NAME, adminCookieOptions } from "@/lib/admin-cookie";
import { verifyToken, resolveRoleForEmail } from "@/lib/auth";
import { revokeAdminSession } from "@/lib/admin-sessions";
import { recordSecurityEvent } from "@/lib/audit";
import { getClientIp } from "@/lib/rate-limit";

/**
 * Clears the httpOnly admin cookie and revokes the token's server-side session.
 *
 * The Bearer copy lives in localStorage and is removed by the client; this
 * endpoint exists because JavaScript cannot delete an httpOnly cookie. It stays
 * unauthenticated so logging out always succeeds, but a valid token is revoked
 * when one is supplied. A missing/invalid token simply clears the cookie.
 */
export async function POST(request: NextRequest) {
  const authHeader = request.headers.get("authorization");
  const token =
    (authHeader?.startsWith("Bearer ") ? authHeader.slice(7) : null) ||
    request.cookies.get(ADMIN_COOKIE_NAME)?.value ||
    null;

  if (token) {
    try {
      const payload = verifyToken(token);
      if (payload) {
        const role = await resolveRoleForEmail(payload.email);
        if (payload.sid) {
          await revokeAdminSession(payload.sid, "logout", payload.email);
        }
        await recordSecurityEvent({
          eventType: "admin_logout",
          actor: payload.email,
          role,
          ip: getClientIp(request),
          userAgent: request.headers.get("user-agent") ?? "",
          success: true,
          reason: "logout",
        });
      }
    } catch {
      // Logout must never fail because revocation bookkeeping failed.
    }
  }

  const response = NextResponse.json({ ok: true });
  response.cookies.set(ADMIN_COOKIE_NAME, "", adminCookieOptions(0));
  return response;
}
