import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import jwt from "jsonwebtoken";
import { getDb, ensureInitialized } from "./db";
import { hashPassword, verifyPassword, validatePasswordStrength } from "./password";
import { breachErrorForPassword } from "./breach-check";
import { AUTHOR_NAME_MAX } from "./community";

/**
 * Optional visitor accounts.
 *
 * These are NOT a second admin system and they do not gate the website: every
 * public price, chart, article and page stays readable without an account. An
 * account only adds ownership of forum posts plus a dashboard of that member's
 * own real activity.
 *
 * Password storage is shared with the admin side (`./password`), so passwords
 * are salted scrypt hashes and never stored or returned in plain text.
 */

const JWT_SECRET = process.env.JWT_SECRET || "";

if (!JWT_SECRET) {
  throw new Error(
    "JWT_SECRET is not configured. Account sessions cannot be signed, which would allow anyone to forge a session. Set JWT_SECRET in the environment."
  );
}

/** Only ever sign/verify with HMAC-SHA256, and only with this audience. */
const JWT_ALGORITHM = "HS256" as const;
/**
 * Member sessions last 30 days and slide forward on use, so a returning visitor
 * stays signed in across browser restarts without an unlimited token. The
 * cookie is HttpOnly + SameSite=Lax (+ Secure in production) and the account
 * row's `session_version` can revoke every token immediately (password change,
 * suspension or explicit sign-out).
 */
export const USER_SESSION_DAYS = 30;
const TOKEN_EXPIRY = `${USER_SESSION_DAYS}d`;
const TOKEN_MAX_AGE_SECONDS = USER_SESSION_DAYS * 24 * 60 * 60;

/**
 * Separate cookie name and `aud` claim from the admin session, so an admin token
 * can never be replayed as a member session (or the reverse).
 */
export const USER_COOKIE = "user_token";
const USER_AUDIENCE = "user";

export const USER_NAME_MAX = AUTHOR_NAME_MAX;
export const USER_EMAIL_MAX = 254;
export const USER_PASSWORD_MAX = 200;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export interface PublicUser {
  id: number;
  name: string;
  email: string;
  created_at: string;
  status: UserStatus;
  /** Small, client-resized avatar data URL. Empty string means "use initials". */
  avatar_url: string;
}

export type UserStatus = "active" | "suspended" | "disabled" | "deleted";

/** Internal row shape carrying the membership-state fields used by admin gating. */
interface UserRow {
  id: number;
  name: string;
  email: string;
  password_hash?: string;
  is_active: number;
  status: UserStatus;
  suspension_reason: string;
  suspension_expires_at: string | null;
  last_login_at: string | null;
  created_at: string;
  session_version?: number;
}

/**
 * Whether an account may keep using the site.
 *
 * - disabled / deleted: always blocked (soft delete keeps foreign keys intact).
 * - suspended: blocked, UNLESS the suspension already expired (inactive set and
 *   past) - an expired suspension is treated as automatically lifted.
 * - is_active = 0: blocked regardless of status.
 */
export function userIsBlocked(row: {
  is_active: number;
  status: string;
  suspension_expires_at: string | null;
}): boolean {
  if (Number(row.is_active) !== 1) return true;
  if (row.status === "disabled" || row.status === "deleted") return true;
  if (row.status === "suspended") {
    const expiresAt = row.suspension_expires_at;
    if (!expiresAt) return true;
    const time = new Date(expiresAt).getTime();
    if (Number.isNaN(time)) return true;
    return time > Date.now();
  }
  return false;
}

interface UserTokenPayload {
  sub: number;
  aud: string;
  /** Session generation at signing time; compared against the stored value. */
  ver?: number;
  iat?: number;
  exp?: number;
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isValidEmail(email: string): boolean {
  return email.length > 0 && email.length <= USER_EMAIL_MAX && EMAIL_RE.test(email);
}

/** Removes `<`/`>` so a display name can never inject markup. */
export function sanitizeUserName(name: string): string {
  return name.replace(/[<>]/g, "").trim().slice(0, USER_NAME_MAX);
}

export function generateUserToken(userId: number, sessionVersion = 0): string {
  return jwt.sign(
    { sub: userId, aud: USER_AUDIENCE, ver: sessionVersion } satisfies UserTokenPayload,
    JWT_SECRET,
    {
      expiresIn: TOKEN_EXPIRY,
      algorithm: JWT_ALGORITHM,
    }
  );
}

/**
 * Verifies a session token and returns its account id and session generation, or
 * `null`. A token minted before the session-version column existed carries no
 * `ver` claim and is treated as generation 0.
 */
export function verifyUserToken(token: string): { id: number; version: number } | null {
  try {
    const payload = jwt.verify(token, JWT_SECRET, {
      algorithms: [JWT_ALGORITHM],
      audience: USER_AUDIENCE,
      maxAge: TOKEN_EXPIRY,
      complete: false,
    }) as UserTokenPayload | string;

    if (typeof payload === "string" || !payload || typeof payload !== "object") return null;
    const id = Number((payload as UserTokenPayload).sub);
    if (!Number.isInteger(id) || id <= 0) return null;
    const rawVersion = Number((payload as UserTokenPayload).ver);
    const version = Number.isInteger(rawVersion) && rawVersion >= 0 ? rawVersion : 0;
    return { id, version };
  } catch {
    return null;
  }
}

export function userCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: TOKEN_MAX_AGE_SECONDS,
  };
}

/**
 * Resolves a raw session token to the still-active account, enforcing the
 * session generation. Exported so it can be exercised directly (the HTTP
 * `cookies()` accessor is not available to the CLI verification harness).
 */
export async function resolveSessionToken(token: string): Promise<PublicUser | null> {
  const claims = verifyUserToken(token);
  if (claims === null) return null;
  const row = await loadUserRow(claims.id);
  if (!row) return null;
  // Reject a token issued before the last password change.
  if (rowSessionVersion(row) !== claims.version) return null;
  return toPublicUser(row);
}

/** Reads the signed session cookie and resolves the still-active account. */
export async function getCurrentUser(): Promise<PublicUser | null> {
  const token = (await cookies()).get(USER_COOKIE)?.value;
  if (!token) return null;
  return resolveSessionToken(token);
}

/**
 * Resolves the current member and slides the session expiry forward.
 *
 * Called by `/api/auth/me`, which every page load already uses to render the
 * header. The token is only re-signed after the account row and its session
 * generation have both been verified, so a revoked or suspended account cannot
 * extend its own session. Setting cookies is allowed in a route handler but not
 * in a plain server component, hence the dedicated function.
 */
export async function renewUserSession(): Promise<PublicUser | null> {
  const jar = await cookies();
  const token = jar.get(USER_COOKIE)?.value;
  if (!token) return null;

  const claims = verifyUserToken(token);
  if (!claims) return null;

  const row = await loadUserRow(claims.id);
  if (!row) return null;
  if (rowSessionVersion(row) !== claims.version) return null;

  const renewed = generateUserToken(claims.id, claims.version);
  jar.set(USER_COOKIE, renewed, userCookieOptions());
  return toPublicUser(row);
}

/**
 * API guard. Returns the signed-in member, or a 401 response the caller must
 * return verbatim. The account is re-read from the database on every request, so
 * deactivating an account takes effect immediately.
 */
export async function requireUser(): Promise<{ user: PublicUser } | NextResponse> {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  }
  return { user };
}

function rowSessionVersion(row: Record<string, unknown>): number {
  const value = Number(row.session_version);
  return Number.isInteger(value) && value >= 0 ? value : 0;
}

/**
 * Loads the raw account row, returning `null` for a missing or blocked account.
 * Internal: shared by `findUserById` and the session-version check so both use
 * exactly the same blocking rules.
 */
async function loadUserRow(id: number): Promise<Record<string, unknown> | null> {
  await ensureInitialized();
  const db = getDb();
  const result = await db.execute(
    `SELECT id, name, email, avatar_url, is_active, status, suspension_reason, suspension_expires_at,
            last_login_at, created_at, session_version
     FROM users WHERE id = ?`,
    [id]
  );
  const row = result.rows[0] as Record<string, unknown> | undefined;
  if (!row || userIsBlocked(row as unknown as UserRow)) return null;
  return row;
}

export async function findUserById(id: number): Promise<PublicUser | null> {
  const row = await loadUserRow(id);
  return row ? toPublicUser(row) : null;
}

/** Current session generation for one account (0 when unset). */
export async function getUserSessionVersion(userId: number): Promise<number> {
  await ensureInitialized();
  const db = getDb();
  const result = await db.execute("SELECT session_version FROM users WHERE id = ?", [userId]);
  const row = result.rows[0] as Record<string, unknown> | undefined;
  return row ? rowSessionVersion(row) : 0;
}

/**
 * Resolves an active account by (normalized) email. Used by the MFA login step
 * to issue the session cookie without re-verifying the password.
 */
export async function findUserByEmail(email: string): Promise<PublicUser | null> {
  await ensureInitialized();
  const db = getDb();
  const result = await db.execute(
    `SELECT id, name, email, avatar_url, is_active, status, suspension_reason, suspension_expires_at,
            last_login_at, created_at
     FROM users WHERE email = ?`,
    [normalizeEmail(email)]
  );
  const row = result.rows[0] as Record<string, unknown> | undefined;
  if (!row || userIsBlocked(row as unknown as UserRow)) return null;
  return toPublicUser(row);
}

export async function emailIsTaken(email: string, exceptUserId?: number): Promise<boolean> {
  await ensureInitialized();
  const db = getDb();
  const result =
    exceptUserId === undefined
      ? await db.execute("SELECT id FROM users WHERE email = ?", [normalizeEmail(email)])
      : await db.execute("SELECT id FROM users WHERE email = ? AND id <> ?", [
          normalizeEmail(email),
          exceptUserId,
        ]);
  return result.rows.length > 0;
}

export type RegisterResult =
  | { ok: true; user: PublicUser }
  | { ok: false; status: number; error: string };

export async function registerUser(input: {
  name: string;
  email: string;
  password: string;
}): Promise<RegisterResult> {
  const name = sanitizeUserName(input.name);
  const email = normalizeEmail(input.email);
  const password = input.password;

  if (!name) return { ok: false, status: 400, error: "Name is required" };
  if (name.length < 2) return { ok: false, status: 400, error: "Name is too short" };
  if (!isValidEmail(email)) return { ok: false, status: 400, error: "Invalid email address" };
  if (password.length > USER_PASSWORD_MAX) {
    return { ok: false, status: 400, error: "Password is too long" };
  }
  const strength = validatePasswordStrength(password);
  if (!strength.ok) return { ok: false, status: 400, error: strength.error ?? "Weak password" };

  // k-anonymity breach check. Fails open on network errors (see breach-check).
  const breachError = await breachErrorForPassword(password);
  if (breachError) return { ok: false, status: 400, error: breachError };

  await ensureInitialized();
  const db = getDb();

  if (await emailIsTaken(email)) {
    return { ok: false, status: 409, error: "This email is already registered" };
  }

  const passwordHash = hashPassword(password);
  try {
    const result = await db.execute(
      "INSERT INTO users (name, email, password_hash, is_active, created_at, updated_at) VALUES (?, ?, ?, 1, datetime('now'), datetime('now'))",
      [name, email, passwordHash]
    );
    const user = await findUserById(Number(result.lastInsertRowid));
    if (!user) return { ok: false, status: 500, error: "Could not create the account" };
    return { ok: true, user };
  } catch (error) {
    // The unique index is the authority, so a concurrent duplicate signup can
    // never create a second account for the same address.
    if (isUniqueViolation(error)) {
      return { ok: false, status: 409, error: "This email is already registered" };
    }
    throw error;
  }
}

export async function authenticateUser(
  email: string,
  password: string
): Promise<PublicUser | null> {
  await ensureInitialized();
  const db = getDb();
  const result = await db.execute(
    `SELECT id, name, email, avatar_url, password_hash, is_active, status, suspension_reason,
            suspension_expires_at, last_login_at, created_at
     FROM users WHERE email = ?`,
    [normalizeEmail(email)]
  );
  const row = result.rows[0] as Record<string, unknown> | undefined;
  if (!row) return null;
  if (userIsBlocked(row as unknown as UserRow)) return null;

  const stored = String(row.password_hash ?? "");
  if (!verifyPassword(password, stored)) return null;

  // Touch the login timestamp so the Admin -> Users screen can show real
  // engagement. Best effort: a failed write never fails a valid sign-in.
  try {
    await db.execute(
      "UPDATE users SET last_login_at = datetime('now') WHERE id = ?",
      [Number(row.id)] as never[]
    );
  } catch {
    // Ignore.
  }

  return toPublicUser(row);
}

function toPublicUser(row: Record<string, unknown>): PublicUser {
  return {
    id: Number(row.id),
    name: String(row.name ?? ""),
    email: String(row.email ?? ""),
    created_at: String(row.created_at ?? ""),
    status: (String(row.status ?? "active") as UserStatus) || "active",
    avatar_url: String(row.avatar_url ?? ""),
  };
}

export function isUniqueViolation(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /UNIQUE constraint failed|SQLITE_CONSTRAINT_UNIQUE/i.test(message);
}