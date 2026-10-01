import { NextRequest, NextResponse } from "next/server";
import { cookies, headers } from "next/headers";
import {
  verifyToken,
  checkAdminCredentials,
  generateToken,
  resolveRoleFromPayload,
  type AdminRole,
  type JwtPayload,
} from "@/lib/auth";
import { getAdminSecondNonce, getSecurityNonce, ensureInitialized } from "@/lib/db";

export { checkAdminCredentials, generateToken };

let dbInitialized = false;

export async function ensureDbInit(): Promise<void> {
  if (!dbInitialized) {
    await ensureInitialized();
    dbInitialized = true;
  }
}

/**
 * Authenticates the request and returns the verified token payload.
 * Returns a 401 NextResponse when the request is not authenticated.
 *
 * The role is always derived server-side: it comes from the signed token AND is
 * re-resolved from server-side configuration via `resolveRoleFromPayload`, never
 * from the request body, query, headers or localStorage.
 *
 * `request` is accepted so every admin guard shares one signature; credentials
 * come from the `Authorization` header via `headers()`.
 */
export async function authenticate(
  _request: NextRequest
): Promise<{ payload: JwtPayload; role: AdminRole } | NextResponse> {
  const authHeader = (await headers()).get("authorization");

  let token: string | null = null;

  if (authHeader?.startsWith("Bearer ")) {
    token = authHeader.substring(7);
  }

  if (!token) {
    const cookieStore = await cookies();
    token = cookieStore.get("admin_token")?.value || null;
  }

  if (!token) {
    return NextResponse.json(
      { error: "Authentication required" },
      { status: 401 }
    );
  }

  const payload = verifyToken(token);
  if (!payload) {
    return NextResponse.json(
      { error: "Invalid or expired token" },
      { status: 401 }
    );
  }

  // The email must still map to a configured account, and the role is taken
  // from server-side configuration. A token whose email was de-configured
  // loses all access immediately.
  const role = await resolveRoleFromPayload(payload);
  if (!role) {
    return NextResponse.json(
      { error: "Account is no longer authorized" },
      { status: 403 }
    );
  }

  // Each account is checked against its own nonce, so saving a new owner or
  // second-admin password revokes that account's existing sessions without
  // signing the other role out.
  try {
    const expectedNonce =
      role === "admin" ? await getAdminSecondNonce() : await getSecurityNonce();
    const payloadNonce = (payload as { nonce?: string }).nonce ?? "";
    if (expectedNonce && payloadNonce !== expectedNonce) {
      return NextResponse.json(
        { error: "Session revoked. Please sign in again." },
        { status: 401 }
      );
    }
  } catch {
    return NextResponse.json(
      { error: "Authentication error" },
      { status: 500 }
    );
  }

  return { payload, role };
}

/**
 * Authenticates the request. Returns a NextResponse on failure and `null` when
 * the caller is authenticated and holds one of `allowedRoles`.
 *
 * Always pass an explicit `allowedRoles` so every write path is role-scoped;
 * omitting it defaults to the least-privileged reading role set.
 */
export async function authCheck(
  request: NextRequest,
  allowedRoles: AdminRole[] = ["owner", "admin"]
): Promise<NextResponse | null> {
  const result = await authenticate(request);
  if (result instanceof NextResponse) return result;

  if (!allowedRoles.includes(result.role)) {
    return NextResponse.json(
      { error: "Insufficient permissions for this action" },
      { status: 403 }
    );
  }

  return null;
}

/** Gate for owner-only operations (auth settings, approvals). */
export async function requireOwner(request: NextRequest): Promise<NextResponse | null> {
  return authCheck(request, ["owner"]);
}
