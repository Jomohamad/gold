import { NextRequest, NextResponse } from "next/server";
import { authenticate, ensureDbInit } from "@/lib/admin-auth";
import { ADMIN_COOKIE_NAME, adminCookieOptions } from "@/lib/admin-cookie";
import { resolveAdminPathAccess } from "@/lib/admin-permissions";

/**
 * PAGE-LEVEL access check, called by the admin shell on navigation.
 *
 * Server-side enforcement is still done by each route and by the admin page
 * guard in proxy.ts; this endpoint exists so the panel can render the right UI
 * (menu, 403 screen) without guessing from localStorage. It deliberately never
 * returns a 401 itself - it resolves the account through the normal
 * `authenticate` path (which answers 401/403 when the token is missing, invalid
 * or revoked) and otherwise reports the server's verdict.
 */
export async function GET(request: NextRequest) {
  try {
    await ensureDbInit();
  } catch (error) {
    console.error("admin access: database unavailable:", error);
    return NextResponse.json(
      { error: "Server is temporarily unavailable", code: "db_unavailable" },
      { status: 503 }
    );
  }

  const session = await authenticate(request);
  if (session instanceof NextResponse) return session;

  const pathname = request.nextUrl.searchParams.get("path") || "";
  const path = pathname.replace(/\/+$/, "") || "/admin";

  const verdict = resolveAdminPathAccess(session.role, session.permissions, path);

  const response = NextResponse.json({
    allowed: verdict.allowed,
    role: session.role,
    email: session.email,
    path,
    permission: verdict.permission,
    ownerOnly: verdict.ownerOnly,
    permissions: [...session.permissions].sort(),
  });

  // Upgrade a session that authenticated with the Bearer token (localStorage)
  // to the httpOnly cookie too, so the server-side page guard in proxy.ts can
  // protect the next document/RSC request. The cookie carries the same verified
  // token; no new privilege is minted here.
  const authHeader = request.headers.get("authorization");
  if (authHeader?.startsWith("Bearer ")) {
    response.cookies.set(ADMIN_COOKIE_NAME, authHeader.substring(7), adminCookieOptions());
  }

  return response;
}
