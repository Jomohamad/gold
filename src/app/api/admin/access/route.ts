import { NextRequest, NextResponse } from "next/server";
import { authenticate, ensureDbInit } from "@/lib/admin-auth";
import {
  permissionForAdminPath,
  isOwnerOnlyAdminPath,
  type AdminPermission,
} from "@/lib/admin-permissions";

/**
 * PAGE-LEVEL access check, called by the admin shell on navigation.
 *
 * Server-side enforcement is still done by each route; this endpoint exists so
 * the panel can render the right UI (menu, 403 screen) without guessing from
 * localStorage. It deliberately never returns a 401 itself - it resolves the
 * account through the normal `authenticate` path (which answers 401/403 when
 * the token is missing/invalid/revoked) and otherwise reports `allowed`.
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

  let allowed = true;
  let requiredPermission: AdminPermission | null = null;

  if (session.role !== "owner") {
    if (isOwnerOnlyAdminPath(path)) {
      allowed = false;
    } else {
      requiredPermission = permissionForAdminPath(path);
      if (requiredPermission !== null && !session.permissions.has(requiredPermission)) {
        allowed = false;
      }
    }
  }

  return NextResponse.json({
    allowed,
    role: session.role,
    email: session.email,
    path,
    permission: requiredPermission,
    permissions: [...session.permissions].sort(),
  });
}
