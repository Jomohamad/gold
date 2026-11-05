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
import { ADMIN_COOKIE_NAME } from "@/lib/admin-cookie";
import {
  ALL_ADMIN_PERMISSIONS,
  parseModeratorPermissions,
  permissionSatisfied,
  type PermissionKey,
} from "@/lib/admin-permissions";
import { validateAdminSession } from "@/lib/admin-sessions";
import { recordAccessDenied } from "@/lib/audit";
import { getClientIp } from "@/lib/rate-limit";

/** Request context for a denial audit entry; never contains credentials. */
function denialContext(request: NextRequest) {
  return {
    target: request.nextUrl?.pathname ?? "",
    ip: getClientIp(request),
    userAgent: request.headers.get("user-agent") ?? "",
  };
}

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
   * key; an admin/moderator receives exactly what was granted on its row.
   */
  permissions: Set<PermissionKey>;
}

const ownerPermissionSet: Set<PermissionKey> = new Set(ALL_ADMIN_PERMISSIONS);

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
  return authenticateFromHeader(authHeader);
}

/** Parses the bearer token / admin cookie out of the request. */
async function authenticateFromHeader(
  authHeader: string | null
): Promise<AdminSession | NextResponse> {
  let token: string | null = null;

  if (authHeader?.startsWith("Bearer ")) {
    token = authHeader.substring(7);
  }

  if (!token) {
    const cookieStore = await cookies();
    token = cookieStore.get(ADMIN_COOKIE_NAME)?.value || null;
  }

  if (!token) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  return authenticateToken(token);
}

/**
 * Verifies a raw admin token and resolves the live server-side session.
 *
 * This is the shared entry point for header/cookie authentication and for the
 * server-side page guard in `proxy.ts`. It never trusts a role supplied by the
 * caller: the role, blocked state and permissions are resolved from server
 * configuration / the moderators table.
 */
export async function authenticateToken(
  token: string | null
): Promise<AdminSession | NextResponse> {
  if (!token) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  const payload = verifyToken(token);
  if (!payload) {
    return NextResponse.json({ error: "Invalid or expired token" }, { status: 401 });
  }

  return authenticatePayload(payload);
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

    // New tokens carry a revocable session id. Legacy tokens issued before the
    // admin_sessions table existed have no sid and remain valid through the
    // nonce check above until they expire, so the upgrade signs nobody out.
    if (payload.sid) {
      const live = await validateAdminSession(payload.sid, email);
      if (!live) {
        return NextResponse.json(
          { error: "Session revoked. Please sign in again." },
          { status: 401 }
        );
      }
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
): Promise<Set<PermissionKey> | null> {
  if (role === "owner") {
    // The OWNER holds every key by definition.
    return ownerPermissionSet;
  }

  try {
    const { findModeratorByEmail, moderatorIsBlocked } = await import("./moderators");
    const moderator = await findModeratorByEmail(email);
    if (!moderator || moderatorIsBlocked(moderator)) return null;
    return new Set<PermissionKey>(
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
  allowedRoles: AdminRole[] = ["owner", "admin", "moderator"]
): Promise<NextResponse | null> {
  const result = await authenticate(request);
  if (result instanceof NextResponse) return result;

  if (!allowedRoles.includes(result.role)) {
    await recordAccessDenied({
      actor: result.email,
      role: result.role,
      permission: `role:${allowedRoles.join("|")}`,
      ...denialContext(request),
    });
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
  permission: PermissionKey
): Promise<NextResponse | null> {
  const result = await requirePermissionSession(request, permission);
  return result instanceof NextResponse ? result : null;
}

/**
 * Same authorization as `requirePermission`, but returns the verified session
 * so a mutating route can write an audit entry naming the real actor without a
 * second authentication round-trip.
 */
export async function requirePermissionSession(
  request: NextRequest,
  permission: PermissionKey
): Promise<AdminSession | NextResponse> {
  const session = await authenticate(request);
  if (session instanceof NextResponse) return session;

  if (session.role === "owner") return session;
  if (!permissionSatisfied(session.permissions, permission)) {
    await recordAccessDenied({
      actor: session.email,
      role: session.role,
      permission,
      ...denialContext(request),
    });
    return NextResponse.json(
      { error: "You do not have permission to perform this action" },
      { status: 403 }
    );
  }
  return session;
}

/** Gate for owner-only operations (moderator management, approvals). */
export async function requireOwner(request: NextRequest): Promise<NextResponse | null> {
  return authCheck(request, ["owner"]);
}

/**
 * Owner-only gate that also returns the verified session, so account-management
 * routes can pass the actor to the library and write a meaningful audit entry.
 */
export async function requireOwnerSession(
  request: NextRequest
): Promise<AdminSession | NextResponse> {
  const session = await authenticate(request);
  if (session instanceof NextResponse) return session;

  if (session.role !== "owner") {
    await recordAccessDenied({
      actor: session.email,
      role: session.role,
      permission: "role:owner",
      ...denialContext(request),
    });
    return NextResponse.json(
      { error: "Insufficient permissions for this action" },
      { status: 403 }
    );
  }

  return session;
}