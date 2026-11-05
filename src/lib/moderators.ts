import { randomBytes } from "node:crypto";
import { deleteSetting, ensureInitialized, getDb, getSetting, setSetting } from "./db";
import { generateNonce, hashPassword, validatePasswordStrength } from "./password";
import { breachErrorForPassword } from "./breach-check";
import { roleForEmail } from "./auth";
import { INSECURE_DEFAULTS } from "./env";
import {
  ALL_ADMIN_PERMISSIONS,
  ALL_PERMISSION_KEYS,
  parseModeratorPermissions,
  type PermissionKey,
} from "./admin-permissions";
import { revokeAdminSessionsForEmail } from "./admin-sessions";

/**
 * Moderator accounts.
 *
 * Moderators are the panel's second-tier accounts: the Owner grants each one a
 * subset of `AdminPermission`. Every moderator is stored here (NOT as a member
 * in `users`, so the two systems can never collide). The Owner account is never
 * stored in a table - it is always the `ADMIN_EMAIL` environment account, so no
 * database row can ever take ownership away.
 *
 * Passwords are salted scrypt hashes (`./password`), never plain text. Each
 * moderator has its own session `nonce`, so a password reset revokes just that
 * account's sessions.
 */

export type ModeratorStatus = "active" | "suspended" | "disabled";

/**
 * Staff tiers below the Owner. `admin` is a label for a more senior delegated
 * account; it never bypasses a permission check and can never manage accounts.
 */
export type StaffRole = "admin" | "moderator";

export interface ModeratorRow {
  id: number;
  public_id: string;
  role: StaffRole;
  name: string;
  email: string;
  password_hash: string;
  permissions_json: string;
  is_active: number;
  status: ModeratorStatus;
  suspension_reason: string;
  suspension_expires_at: string | null;
  nonce: string;
  last_login_at: string | null;
  created_at: string;
  updated_at: string;
}

/** Moderator data that may be returned to clients. Never includes the hash. */
export interface PublicModerator {
  /** Random public identifier used by the API/UI instead of the DB primary key. */
  public_id: string;
  role: StaffRole;
  name: string;
  email: string;
  permissions: PermissionKey[];
  is_active: number;
  status: ModeratorStatus;
  suspension_reason: string;
  suspension_expires_at: string | null;
  last_login_at: string | null;
  created_at: string;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ALL_PERMISSION_SET_FOR_DEDUPE = new Set<string>(ALL_PERMISSION_KEYS);

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function isUniqueViolation(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /UNIQUE constraint failed|SQLITE_CONSTRAINT_UNIQUE/i.test(message);
}

/** A moderator cannot sign in when disabled/permanently suspended (or past a suspension expiry). */
export function moderatorIsBlocked(row: {
  is_active: number;
  status: string;
  suspension_expires_at: string | null;
}): boolean {
  if (Number(row.is_active) !== 1) return true;
  if (row.status === "disabled") return true;
  if (row.status === "suspended") {
    const expiresAt = row.suspension_expires_at;
    if (!expiresAt) return true;
    const time = new Date(expiresAt).getTime();
    if (Number.isNaN(time)) return true;
    return time > Date.now();
  }
  return false;
}

function rowToModerator(row: Record<string, unknown>): ModeratorRow {
  return {
    id: Number(row.id),
    public_id: String(row.public_id ?? ""),
    role: String(row.role) === "admin" ? "admin" : "moderator",
    name: String(row.name ?? ""),
    email: String(row.email ?? ""),
    password_hash: String(row.password_hash ?? ""),
    permissions_json: String(row.permissions_json ?? "[]"),
    is_active: Number(row.is_active ?? 1),
    status: (["active", "suspended", "disabled"].includes(String(row.status))
      ? String(row.status)
      : "active") as ModeratorStatus,
    suspension_reason: String(row.suspension_reason ?? ""),
    suspension_expires_at: row.suspension_expires_at ? String(row.suspension_expires_at) : null,
    nonce: String(row.nonce ?? ""),
    last_login_at: row.last_login_at ? String(row.last_login_at) : null,
    created_at: String(row.created_at ?? ""),
    updated_at: String(row.updated_at ?? ""),
  };
}

function toPublicModerator(row: ModeratorRow): PublicModerator {
  return {
    public_id: row.public_id,
    role: row.role,
    name: row.name,
    email: row.email,
    permissions: parseModeratorPermissions(row.permissions_json),
    is_active: row.is_active,
    status: row.status,
    suspension_reason: row.suspension_reason,
    suspension_expires_at: row.suspension_expires_at,
    last_login_at: row.last_login_at,
    created_at: row.created_at,
  };
}

export async function findModeratorByEmail(email: string): Promise<ModeratorRow | null> {
  await ensureInitialized();
  const db = getDb();
  const result = await db.execute("SELECT * FROM moderators WHERE email = ?", [normalizeEmail(email)]);
  const row = result.rows[0] as Record<string, unknown> | undefined;
  return row ? rowToModerator(row) : null;
}

export async function getModeratorNonceByEmail(email: string): Promise<string> {
  const mod = await findModeratorByEmail(email);
  return mod?.nonce ?? "";
}

/** Looks up an account by its random public identifier (never a DB primary key). */
export async function findModeratorByPublicId(publicId: string): Promise<ModeratorRow | null> {
  if (!publicId || typeof publicId !== "string") return null;
  await ensureInitialized();
  const db = getDb();
  const result = await db.execute("SELECT * FROM moderators WHERE public_id = ?", [
    publicId.trim(),
  ]);
  const row = result.rows[0] as Record<string, unknown> | undefined;
  return row ? rowToModerator(row) : null;
}

export async function listModerators(): Promise<PublicModerator[]> {
  await ensureInitialized();
  const db = getDb();
  const result = await db.execute(
    `SELECT id, public_id, role, name, email, permissions_json, is_active, status,
            suspension_reason, suspension_expires_at, last_login_at, created_at
     FROM moderators ORDER BY id ASC`
  );
  return (result.rows as Record<string, unknown>[]).map((row) =>
    toPublicModerator(rowToModerator(row))
  );
}

export type ModeratorResult = { ok: true; id?: number; publicId?: string } | { ok: false; error: string };

export async function createModerator(input: {
  name: string;
  email: string;
  password: string;
  permissions: PermissionKey[];
  role?: StaffRole;
  actorEmail?: string;
}): Promise<ModeratorResult> {
  const email = normalizeEmail(input.email);
  if (!EMAIL_RE.test(email)) {
    return { ok: false, error: "A valid email address is required." };
  }
  const name = input.name.trim().slice(0, 80);
  if (!name) {
    return { ok: false, error: "A name is required." };
  }
  const ownerEmail = process.env.ADMIN_EMAIL;
  if (ownerEmail && email === normalizeEmail(ownerEmail)) {
    return { ok: false, error: "This is the owner account; choose a different address." };
  }

  const role: StaffRole = input.role === "admin" ? "admin" : "moderator";
  // Defence in depth: creating an `admin` tier account is an owner-only action,
  // even if a future caller reaches this helper outside the owner-only route.
  if (role === "admin" && input.actorEmail && roleForEmail(input.actorEmail) !== "owner") {
    return { ok: false, error: "Only the owner can create an admin account." };
  }

  const strength = validatePasswordStrength(input.password);
  if (!strength.ok) return { ok: false, error: strength.error as string };
  const breachError = await breachErrorForPassword(input.password);
  if (breachError) return { ok: false, error: breachError };

  if (await findModeratorByEmail(email)) {
    return { ok: false, error: "A staff account with this email already exists." };
  }

  const permissions = dedupePermissions(input.permissions);
  const publicId = randomBytes(18).toString("hex");

  await ensureInitialized();
  const db = getDb();
  try {
    const result = await db.execute(
      `INSERT INTO moderators
         (public_id, role, name, email, password_hash, permissions_json, is_active, status, nonce, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 1, 'active', ?, datetime('now'), datetime('now'))`,
      [
        publicId,
        role,
        name,
        email,
        hashPassword(input.password),
        JSON.stringify(permissions),
        generateNonce(),
      ]
    );
    return { ok: true, id: Number(result.lastInsertRowid), publicId };
  } catch (error) {
    if (isUniqueViolation(error)) {
      return { ok: false, error: "A staff account with this email already exists." };
    }
    throw error;
  }
}

export type ModeratorPatch = {
  name?: string;
  email?: string;
  role?: StaffRole;
  permissions?: PermissionKey[];
  status?: ModeratorStatus;
  suspension_reason?: string;
  suspension_expires_at?: string | null;
  password?: string;
};

export async function updateModerator(
  id: number,
  patch: ModeratorPatch,
  actorEmail?: string
): Promise<ModeratorResult> {
  await ensureInitialized();
  const db = getDb();

  const existing = await findModeratorById(id);
  if (!existing) return { ok: false, error: "Staff account not found." };

  // The environment-owned Owner is never a manageable row. Even a legacy row
  // that happens to carry the owner address cannot be edited through this path.
  if (roleForEmail(existing.email) === "owner" || (process.env.ADMIN_EMAIL && normalizeEmail(existing.email) === normalizeEmail(process.env.ADMIN_EMAIL))) {
    return { ok: false, error: "The owner account cannot be modified through this path." };
  }

  // Account, role, permission and password changes are owner-only. The route is
  // already owner-only; this is the server-side backstop for other callers.
  if (actorEmail && roleForEmail(actorEmail) !== "owner") {
    return { ok: false, error: "Only the owner can update staff accounts." };
  }

  const updates: string[] = [];
  const args: unknown[] = [];

  if (patch.name !== undefined) {
    const name = patch.name.trim().slice(0, 80);
    if (!name) return { ok: false, error: "A name is required." };
    updates.push("name = ?");
    args.push(name);
  }
  if (patch.email !== undefined) {
    const email = normalizeEmail(patch.email);
    if (!EMAIL_RE.test(email)) return { ok: false, error: "A valid email address is required." };
    const ownerEmail = process.env.ADMIN_EMAIL;
    if (ownerEmail && email === normalizeEmail(ownerEmail)) {
      return { ok: false, error: "This is the owner account; choose a different address." };
    }
    const clash = await findModeratorByEmail(email);
    if (clash && clash.id !== id) {
      return { ok: false, error: "A moderator with this email already exists." };
    }
    updates.push("email = ?");
    args.push(email);
  }
  if (patch.role !== undefined) {
    if (patch.role !== "admin" && patch.role !== "moderator") {
      return { ok: false, error: "Invalid role." };
    }
    updates.push("role = ?");
    args.push(patch.role);
  }
  if (patch.permissions !== undefined) {
    updates.push("permissions_json = ?");
    args.push(JSON.stringify(dedupePermissions(patch.permissions)));
  }
  if (patch.status !== undefined) {
    const status = patch.status;
    if (!["active", "suspended", "disabled"].includes(status)) {
      return { ok: false, error: "Invalid status." };
    }
    updates.push("status = ?", "is_active = ?");
    args.push(status, status === "disabled" ? 0 : 1);
  }
  if (patch.suspension_reason !== undefined) {
    updates.push("suspension_reason = ?");
    args.push(String(patch.suspension_reason || "").slice(0, 500));
  }
  if (patch.suspension_expires_at !== undefined) {
    updates.push("suspension_expires_at = ?");
    args.push(patch.suspension_expires_at ? String(patch.suspension_expires_at) : null);
  }
  if (patch.password !== undefined) {
    // The owner account is never a moderator row, but a legacy migration could
    // have stored the owner address in this table. Refuse to reset it here so no
    // password operation can ever overwrite the main admin account.
    if (roleForEmail(existing.email) === "owner") {
      return { ok: false, error: "The owner password cannot be reset through this path." };
    }
    const strength = validatePasswordStrength(patch.password);
    if (!strength.ok) return { ok: false, error: strength.error as string };
    const breachError = await breachErrorForPassword(patch.password);
    if (breachError) return { ok: false, error: breachError };
    updates.push("password_hash = ?", "nonce = ?");
    args.push(hashPassword(patch.password), generateNonce());
  }

  if (updates.length === 0) return { ok: true, id };
  updates.push("updated_at = datetime('now')");
  args.push(id);

  await db.execute(`UPDATE moderators SET ${updates.join(", ")} WHERE id = ?`, args as never[]);

  // A password reset rotates the nonce, which already invalidates every token.
  // Also mark the revocable session rows so the audit/session list is truthful.
  if (patch.password !== undefined) {
    try {
      await revokeAdminSessionsForEmail(existing.email, "password_reset");
    } catch {
      // The nonce rotation above is the security boundary; session bookkeeping
      // must not turn a successful reset into a failure.
    }
  }

  // Suspension/disable is enforced on every request by resolvePermissions, but
  // marking the session rows revoked keeps the owner's session view truthful.
  if (patch.status === "suspended" || patch.status === "disabled") {
    try {
      await revokeAdminSessionsForEmail(existing.email, `account_${patch.status}`);
    } catch {
      // Non-fatal: the blocked-state check still denies the account.
    }
  }

  return { ok: true, id, publicId: existing.public_id };
}

export async function findModeratorById(id: number): Promise<ModeratorRow | null> {
  await ensureInitialized();
  const db = getDb();
  const result = await db.execute("SELECT * FROM moderators WHERE id = ?", [id]);
  const row = result.rows[0] as Record<string, unknown> | undefined;
  return row ? rowToModerator(row) : null;
}

/** Removes a staff row entirely. Their token stops resolving immediately. */
export async function deleteModerator(
  id: number,
  actorEmail?: string
): Promise<ModeratorResult> {
  await ensureInitialized();
  const db = getDb();

  const existing = await findModeratorById(id);
  if (!existing) return { ok: false, error: "Staff account not found." };

  // Owner protection: the owner is environment-defined and can never be deleted
  // by an ordinary account-management call, including a legacy duplicate row.
  if (
    roleForEmail(existing.email) === "owner" ||
    (process.env.ADMIN_EMAIL &&
      normalizeEmail(existing.email) === normalizeEmail(process.env.ADMIN_EMAIL))
  ) {
    return { ok: false, error: "The owner account cannot be deleted." };
  }
  if (actorEmail && roleForEmail(actorEmail) !== "owner") {
    return { ok: false, error: "Only the owner can delete staff accounts." };
  }

  try {
    await revokeAdminSessionsForEmail(existing.email, "account_deleted");
  } catch {
    // Deleting the row is the authoritative revocation: it no longer resolves.
  }
  await db.execute("DELETE FROM moderators WHERE id = ?", [id]);
  return { ok: true, id, publicId: existing.public_id };
}

/**
 * Revokes every outstanding session for a staff account without changing its
 * password. Rotating the nonce is the authoritative check; the session rows are
 * marked revoked for the owner's session view/audit trail.
 */
export async function revokeModeratorSessions(
  id: number,
  actorEmail?: string
): Promise<ModeratorResult> {
  await ensureInitialized();
  const db = getDb();
  const existing = await findModeratorById(id);
  if (!existing) return { ok: false, error: "Staff account not found." };
  if (actorEmail && roleForEmail(actorEmail) !== "owner") {
    return { ok: false, error: "Only the owner can revoke staff sessions." };
  }

  const nonce = generateNonce();
  await db.execute(
    "UPDATE moderators SET nonce = ?, updated_at = datetime('now') WHERE id = ?",
    [nonce, id]
  );
  try {
    await revokeAdminSessionsForEmail(existing.email, "owner_revoked_sessions");
  } catch {
    // Nonce rotation already invalidated the tokens.
  }
  return { ok: true, id, publicId: existing.public_id };
}

/** Records a successful moderator sign-in (best effort). */
export async function recordModeratorLogin(email: string): Promise<void> {
  try {
    await ensureInitialized();
    const db = getDb();
    await db.execute(
      "UPDATE moderators SET last_login_at = datetime('now'), updated_at = datetime('now') WHERE email = ?",
      [normalizeEmail(email)]
    );
  } catch {
    // A login that succeeds must not fail because a timestamp could not be set.
  }
}

/**
 * Applies a moderator's own new password and rotates THAT account's nonce, so
 * its other sessions stop working without touching the owner or other staff.
 *
 * Server-side target rules:
 * - The target must be a moderator row; the OWNER password can never be
 *   changed, reset or overwritten through this path.
 * - The caller must either be the target account itself (lower-tier staff can
 *   change only their own password) or the OWNER (who may reset any moderator).
 * Every other combination - in particular one moderator targeting a colleague
 * or the owner - is refused here, not just in the calling route.
 */
export async function changeModeratorPassword(
  actorEmail: string,
  targetEmail: string,
  newPassword: string
): Promise<ModeratorResult> {
  const strength = validatePasswordStrength(newPassword);
  if (!strength.ok) return { ok: false, error: strength.error as string };
  const breachError = await breachErrorForPassword(newPassword);
  if (breachError) return { ok: false, error: breachError };

  const actorRole = roleForEmail(actorEmail);
  if (roleForEmail(targetEmail) === "owner") {
    return { ok: false, error: "The owner password cannot be changed through this path." };
  }
  if (actorRole !== "owner" && normalizeEmail(actorEmail) !== normalizeEmail(targetEmail)) {
    return { ok: false, error: "You can only change your own password." };
  }

  await ensureInitialized();
  const db = getDb();
  const result = await db.execute(
    `UPDATE moderators
     SET password_hash = ?, nonce = ?, updated_at = datetime('now')
     WHERE email = ?`,
    [hashPassword(newPassword), generateNonce(), normalizeEmail(targetEmail)] as never[]
  );
  if (Number(result.rowsAffected) === 0) {
    return { ok: false, error: "Moderator not found." };
  }
  try {
    await revokeAdminSessionsForEmail(targetEmail, "password_changed");
  } catch {
    // Nonce rotation above is authoritative.
  }
  return { ok: true };
}

function dedupePermissions(permissions: readonly PermissionKey[]): PermissionKey[] {
  const seen = new Set<string>();
  const result: PermissionKey[] = [];
  for (const permission of permissions) {
    if (ALL_PERMISSION_SET_FOR_DEDUPE.has(permission) && !seen.has(permission)) {
      seen.add(permission);
      result.push(permission);
    }
  }
  return result;
}

/**
 * One-time migration: converts the legacy single "second admin" account (stored
 * in `settings` under `admin_second_*`, or configured through the optional
 * `ADMIN_SECOND_EMAIL`/`ADMIN_SECOND_PASSWORD` environment variables) into a
 * modern moderator row with full permissions. Idempotent: runs once per
 * database (skips when moderators already exist) and deletes the legacy keys so
 * it can never re-run or re-enable a removed manager.
 */
export async function migrateLegacyAdminAccounts(): Promise<void> {
  const db = getDb();
  try {
    await db.execute("SELECT COUNT(*) FROM moderators");
  } catch {
    // Defensive path for the standalone call case (e.g. invoked from a route
    // before any other query). When reached from seedDefaultData() the table
    // already exists, so this branch never runs - calling ensureInitialized()
    // unconditionally here would await the very in-flight init promise from
    // inside itself and deadlock every first database access.
    await ensureInitialized();
  }

  const countResult = await db.execute("SELECT COUNT(*) AS c FROM moderators");
  if (Number((countResult.rows[0] as Record<string, unknown> | undefined)?.c ?? 0) > 0) return;

  // A removed manager must never come back, either from settings or from env.
  if ((await getSetting("admin_second_disabled")) === "1") return;

  const storedEmail = await getSetting("admin_second_email");
  const storedHash = await getSetting("admin_second_password_hash");
  const legacyNonce = await getSetting("admin_second_nonce");

  if (storedEmail && storedHash) {
    await insertLegacyManager(storedEmail, storedHash, legacyNonce || undefined);
    await cleanupLegacyKeys();
    return;
  }

  // Optional environment fallback, only when no manager was ever saved.
  const envEmail = process.env.ADMIN_SECOND_EMAIL;
  const envPassword = process.env.ADMIN_SECOND_PASSWORD;
  const ownerEmail = process.env.ADMIN_EMAIL;
  if (
    envEmail &&
    envPassword &&
    (!ownerEmail || envEmail.trim().toLowerCase() !== ownerEmail.trim().toLowerCase()) &&
    envPassword !== INSECURE_DEFAULTS.ADMIN_SECOND_PASSWORD &&
    validatePasswordStrength(envPassword).ok
  ) {
    await insertLegacyManager(envEmail.trim().toLowerCase(), hashPassword(envPassword), legacyNonce || undefined);
  }

  await cleanupLegacyKeys();
}

async function insertLegacyManager(
  email: string,
  passwordHash: string,
  nonce: string | undefined
): Promise<void> {
  const db = getDb();
  await db.execute(
    `INSERT INTO moderators
       (public_id, role, name, email, password_hash, permissions_json, is_active, status, nonce, created_at, updated_at)
     VALUES (?, 'moderator', ?, ?, ?, ?, 1, 'active', ?, datetime('now'), datetime('now'))`,
    [
      randomBytes(18).toString("hex"),
      "Manager",
      email,
      passwordHash,
      JSON.stringify([...ALL_ADMIN_PERMISSIONS]),
      nonce || generateNonce(),
    ]
  );
}

async function cleanupLegacyKeys(): Promise<void> {
  await deleteSetting("admin_second_email");
  await deleteSetting("admin_second_password_hash");
  await deleteSetting("admin_second_nonce");
  // Keep the disabled marker meaningful: a manager removed later is still gone.
  await setSetting("admin_second_disabled", "1");
}