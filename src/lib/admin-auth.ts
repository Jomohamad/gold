import { NextRequest, NextResponse } from "next/server";
import { cookies, headers } from "next/headers";
import {
  verifyToken,
  checkAdminCredentials,
  generateToken,
  resolveRoleFromPayload,
  getAdminSessionNonce,
  type AdminRole,
  type JwtPayload,
} from "@/lib/auth";
import { ensureInitialized } from "@/lib/db";
import {
  ALL_ADMIN_PERMISSIONS,
  parseModeratorPermissions,
  type AdminPermission,
} from "@/lib/admin-permissions";

export { checkAdminCredentials, generateToken };

let dbInitialized = false;

export async function ensureDbInit(): Promise<void> {
  if (!dbInitialized) {
    await ensureInitialized();
    dbInitialized = true;
  }
}

export interface AdminSession {
  payload: JwtPayload;
  role: AdminRole;
  email: string;
  /**
   * Permission keys for the signed-in account. The OWNER always receives every
   * key; a moderator receives exactly what was granted on its row.
   */
  permissions: Set<AdminPermission>;
}

const ownerPermissionSet: Set<AdminPermission> = new Set(ALL_ADMIN_PERMISSIONS);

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
): Promise<AdminSession | NextResponse> {
  const authHeader = (await headers()).get("authorization");
  const payload = await authenticateFromHeader(authHeader);
  if (payload instanceof NextResponse) return payload;

  return authenticatePayload(payload);
}

/** Parses the bearer token / admin cookie out of the request. */
async function authenticateFromHeader(
  authHeader: string | null
): Promise<JwtPayload | NextResponse> {
  let token: string | null = null;

  if (authHeader?.startsWith("Bearer ")) {
    token = authHeader.substring(7);
  }

  if (!token) {
    const cookieStore = await cookies();
    token = cookieStore.get("admin_token")?.value || null;
  }

  if (!token) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  const payload = verifyToken(token);
  if (!payload) {
    return NextResponse.json({ error: "Invalid or expired token" }, { status: 401 });
  }

  return payload;
}

/**
 * Runs the server-side checks that turn a verified payload into a session:
 * account must still exist, must not be suspended/disabled, and its session
 * nonce must still be current.
 */
async function authenticatePayload(payload: JwtPayload): Promise<AdminSession | NextResponse> {
  const email = payload.email;

  // The email must still map to a configured account, and the role is taken
  // from server-side configuration. A token whose account was removed loses all
  // access immediately.
  const role = await resolveRoleFromPayload(payload);
  if (!role) {
    return NextResponse.json({ error: "Account is no longer authorized" }, { status: 403 });
  }

  try {
    const expectedNonce = await getAdminSessionNonce(email);
    const payloadNonce = payload.nonce ?? "";
    if (expectedNonce && payloadNonce !== expectedNonce) {
      return NextResponse.json({ error: "Session revoked. Please sign in again." }, { status: 401 });
    }
  } catch {
    return NextResponse.json({ error: "Authentication error" }, { status: 500 });
  }

  const permissions = await resolvePermissions(email, role);
  if (permissions === null) {
    // A moderator that exists but is suspended/disabled must lose access on the
    // very next request, not only at their next sign-in.
    return NextResponse.json(
      { error: "Account is disabled or suspended" },
      { status: 403 }
    );
  }

  return { payload, role, email, permissions };
}

/**
 * Permission set for an account, or `null` when the account is currently barred
 * (moderator disabled / suspended / expired suspension).
 *
 * The OWNER always has every permission; a moderator's set comes from its row.
 */
async function resolvePermissions(
  email: string,
  role: AdminRole
): Promise<Set<AdminPermission> | null> {
  if (role === "owner") {
    // The OWNER holds every key by definition.
    return ownerPermissionSet;
  }

  try {
    const { findModeratorByEmail, moderatorIsBlocked } = await import("./moderators");
    const moderator = await findModeratorByEmail(email);
    if (!moderator || moderatorIsBlocked(moderator)) return null;
    return new Set<AdminPermission>(
      parseModeratorPermissions(moderator.permissions_json)
    );
  } catch {
    return null;
  }
}

/**
 * Authenticates the request. Returns a NextResponse on failure and `null` when
 * the caller is authenticated and holds one of `allowedRoles`.
 *
 * The OWNER always passes the role check; moderators must hold the role.
 */
export async function authCheck(
  request: NextRequest,
  allowedRoles: AdminRole[] = ["owner", "moderator"]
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

/**
 * Authenticates the request and requires a specific permission.
 *
 * The OWNER always holds every permission; a moderator must have `permission`
 * granted on its row. This is the guard the content routes use, so a moderator
 * without e.g. "faq" gets a 403 before any SQL runs.
 */
export async function requirePermission(
  request: NextRequest,
  permission: AdminPermission
): Promise<NextResponse | null> {
  const session = await authenticate(request);
  if (session instanceof NextResponse) return session;

  if (session.role === "owner") return null;
  if (!session.permissions.has(permission)) {
    return NextResponse.json(
      { error: "You do not have permission to perform this action" },
      { status: 403 }
    );
  }
  return null;
}

/** Gate for owner-only operations (moderator management, approvals). */
export async function requireOwner(request: NextRequest): Promise<NextResponse | null> {
  return authCheck(request, ["owner"]);
}