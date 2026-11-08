import { createHash, createPublicKey, randomBytes, verify as verifySignature } from "crypto";
import { getDb, ensureInitialized } from "@/lib/db";
import { hashPassword } from "@/lib/password";
import {
  emailIsTaken,
  findUserById,
  isUniqueViolation,
  normalizeEmail,
  sanitizeUserName,
  type PublicUser,
} from "@/lib/user-auth";

/**
 * Google Sign-In (OAuth 2.0 authorization-code flow with PKCE + OpenID Connect).
 *
 * Security properties enforced here:
 *  - `state` is random, stored server-side, bound to an HttpOnly cookie and
 *    deleted on first use, so a callback cannot be replayed or forged.
 *  - `nonce` binds the ID token to this attempt, preventing token replay.
 *  - The ID token is verified with Google's published RSA keys; the signature,
 *    issuer, audience, expiry and nonce are all checked. It is never trusted
 *    just because it came back from a redirect.
 *  - An existing password account is never linked by email automatically. The
 *    visitor must sign in with their password first; this prevents an attacker
 *    who controls a Google address from taking over an existing account.
 *  - The member accounts table has no role column, so Google can never grant
 *    admin/owner privileges.
 */

const GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GOOGLE_JWKS_URL = "https://www.googleapis.com/oauth2/v3/certs";
const GOOGLE_ISSUERS = new Set(["accounts.google.com", "https://accounts.google.com"]);
const ATTEMPT_TTL_MS = 10 * 60 * 1000;
const CLOCK_SKEW_SECONDS = 60;

export const GOOGLE_STATE_COOKIE = "google_oauth_state";

export type GoogleRedirectIssue =
  | "missing_site_url"
  | "insecure_site_url"
  | "local_site_url"
  | "invalid_redirect_uri"
  | "insecure_redirect_uri"
  | "local_redirect_uri";
export interface GoogleOAuthConfig {
  clientId: string;
  clientSecret: string;
  redirectUri: string | null;
  /** Credentials present, even if the callback URL is unusable. */
  credentialsConfigured: boolean;
  /** Non-null only when the resolved callback URL is not safe to use. */
  redirectIssue: GoogleRedirectIssue | null;
  configured: boolean;
}

export function googleOAuthConfig(): GoogleOAuthConfig {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim() ?? "";
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim() ?? "";
  const redirect = resolveGoogleRedirectUri();
  const credentialsConfigured = Boolean(clientId && clientSecret);
  return {
    clientId,
    clientSecret,
    credentialsConfigured,
    redirectUri: redirect.ok ? redirect.redirectUri : null,
    redirectIssue: redirect.ok ? null : redirect.reason,
    configured: credentialsConfigured && redirect.ok,
  };
}

export function googleOAuthEnabled(): boolean {
  return googleOAuthConfig().configured;
}

/** Development fallback (never used in production). */
const DEV_REDIRECT_URI = "http://localhost:3000/api/auth/google/callback";

/** Hosts that must never receive an OAuth callback from a production deployment. */
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "0.0.0.0", "::1"]);

function hostIsLocal(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  return (
    LOCAL_HOSTS.has(host) || host.endsWith(".localhost") || host.endsWith(".local")
  );
}

export type GoogleRedirectUriResult =
  | { ok: true; redirectUri: string }
  | { ok: false; reason: GoogleRedirectIssue };

interface CallbackUrlIssues {
  malformed: GoogleRedirectIssue;
  insecure: GoogleRedirectIssue;
  local: GoogleRedirectIssue;
}

const SITE_URL_ISSUES: CallbackUrlIssues = {
  malformed: "invalid_redirect_uri",
  insecure: "insecure_site_url",
  local: "local_site_url",
};

const EXPLICIT_URI_ISSUES: CallbackUrlIssues = {
  malformed: "invalid_redirect_uri",
  insecure: "insecure_redirect_uri",
  local: "local_redirect_uri",
};

function validateCallbackUrl(
  raw: string,
  production: boolean,
  issues: CallbackUrlIssues
): GoogleRedirectUriResult {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return { ok: false, reason: issues.malformed };
  }
  // Locality is the more specific violation, so it wins over the scheme check.
  if (production && hostIsLocal(url.hostname)) {
    return { ok: false, reason: issues.local };
  }
  if (production && url.protocol !== "https:") {
    return { ok: false, reason: issues.insecure };
  }
  return { ok: true, redirectUri: raw };
}

/**
 * The single source of the Google callback URL. The exact same value is used in
 * the authorization request (start route) and the token exchange (callback
 * route, via the stored attempt), so Google always sees one redirect URI.
 *
 * Resolution is environment-driven and header-independent:
 *  1. `GOOGLE_REDIRECT_URI`, verbatim, when explicitly set.
 *  2. `NEXT_PUBLIC_SITE_URL` + `/api/auth/google/callback`.
 *  3. Development fallback `http://localhost:3000/api/auth/google/callback`.
 *
 * The request origin is never consulted: a spoofed Host/X-Forwarded-Host header
 * must not be able to point the OAuth handshake somewhere else.
 *
 * In production the resolved URL must be https and non-local, so a deployment
 * can never send users (or the code) to localhost - the `ERR_CONNECTION_REFUSED`
 * this module exists to prevent. When production cannot produce a valid URL,
 * sign-in is reported as disabled (`configured: false`) with a `redirectIssue`
 * instead of guessing.
 */
export function resolveGoogleRedirectUri(): GoogleRedirectUriResult {
  const production = process.env.NODE_ENV === "production";
  const explicit = process.env.GOOGLE_REDIRECT_URI?.trim() || null;
  const site = process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/+$/, "") || null;

  if (explicit) {
    return validateCallbackUrl(explicit, production, EXPLICIT_URI_ISSUES);
  }
  if (site) {
    return validateCallbackUrl(`${site}/api/auth/google/callback`, production, SITE_URL_ISSUES);
  }
  if (production) {
    return { ok: false, reason: "missing_site_url" };
  }
  return { ok: true, redirectUri: DEV_REDIRECT_URI };
}

function base64Url(buffer: Buffer): string {
  return buffer.toString("base64url");
}

function randomToken(bytes = 32): string {
  return base64Url(randomBytes(bytes));
}

export interface OAuthAttempt {
  state: string;
  codeVerifier: string;
  codeChallenge: string;
  nonce: string;
  redirectUri: string;
  nextPath: string;
}

/** Only same-site relative paths are allowed as post-login targets. */
export function sanitizeNextPath(value: string | null | undefined): string {
  if (!value) return "/account";
  const candidate = value.trim();
  if (!candidate.startsWith("/") || candidate.startsWith("//")) return "/account";
  if (/[\\\u0000-\u001f\u007f]/.test(candidate)) return "/account";
  return candidate.slice(0, 2048);
}

export async function createOAuthAttempt(input: {
  redirectUri: string;
  nextPath: string;
}): Promise<OAuthAttempt> {
  await ensureInitialized();
  const db = getDb();
  const state = randomToken(32);
  const codeVerifier = randomToken(48);
  const codeChallenge = base64Url(createHash("sha256").update(codeVerifier).digest());
  const nonce = randomToken(32);
  const expiresAt = new Date(Date.now() + ATTEMPT_TTL_MS).toISOString();

  await db.execute("DELETE FROM oauth_attempts WHERE expires_at <= ?", [
    new Date().toISOString(),
  ]);
  await db.execute(
    `INSERT INTO oauth_attempts
       (state, provider, code_verifier, nonce, redirect_uri, next_path, expires_at)
     VALUES (?, 'google', ?, ?, ?, ?, ?)`,
    [state, codeVerifier, nonce, input.redirectUri, input.nextPath, expiresAt]
  );

  return {
    state,
    codeVerifier,
    codeChallenge,
    nonce,
    redirectUri: input.redirectUri,
    nextPath: input.nextPath,
  };
}

/**
 * Atomically removes and returns the attempt. A replayed callback finds nothing
 * because the row was deleted the first time.
 */
export async function consumeOAuthAttempt(state: string): Promise<{
  codeVerifier: string;
  nonce: string;
  redirectUri: string;
  nextPath: string;
} | null> {
  await ensureInitialized();
  const db = getDb();
  const result = await db.execute(
    `DELETE FROM oauth_attempts
      WHERE state = ? AND provider = 'google' AND expires_at > ?
      RETURNING code_verifier, nonce, redirect_uri, next_path`,
    [state, new Date().toISOString()]
  );
  const row = result.rows[0] as Record<string, unknown> | undefined;
  if (!row) return null;
  return {
    codeVerifier: String(row.code_verifier ?? ""),
    nonce: String(row.nonce ?? ""),
    redirectUri: String(row.redirect_uri ?? ""),
    nextPath: sanitizeNextPath(String(row.next_path ?? "/account")),
  };
}

export function buildGoogleAuthUrl(input: {
  state: string;
  codeChallenge: string;
  nonce: string;
  redirectUri: string;
}): string {
  const config = googleOAuthConfig();
  const url = new URL(GOOGLE_AUTH_URL);
  url.searchParams.set("client_id", config.clientId);
  url.searchParams.set("redirect_uri", input.redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", "openid email profile");
  url.searchParams.set("state", input.state);
  url.searchParams.set("nonce", input.nonce);
  url.searchParams.set("code_challenge", input.codeChallenge);
  url.searchParams.set("code_challenge_method", "S256");
  url.searchParams.set("prompt", "select_account");
  return url.toString();
}

interface GoogleTokenResponse {
  id_token?: unknown;
  access_token?: unknown;
  error?: unknown;
  error_description?: unknown;
}

export async function exchangeGoogleCode(input: {
  code: string;
  redirectUri: string;
  codeVerifier: string;
}): Promise<string> {
  const config = googleOAuthConfig();
  const body = new URLSearchParams({
    code: input.code,
    client_id: config.clientId,
    client_secret: config.clientSecret,
    redirect_uri: input.redirectUri,
    grant_type: "authorization_code",
    code_verifier: input.codeVerifier,
  });

  const response = await fetch(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });

  const payload = (await response.json().catch(() => ({}))) as GoogleTokenResponse;
  if (!response.ok) {
    const reason =
      typeof payload.error_description === "string"
        ? payload.error_description
        : typeof payload.error === "string"
          ? payload.error
          : `HTTP ${response.status}`;
    throw new Error(`Google token exchange failed: ${reason}`);
  }
  if (typeof payload.id_token !== "string" || !payload.id_token) {
    throw new Error("Google token response did not include an ID token");
  }
  return payload.id_token;
}

interface GoogleJwk {
  kid?: string;
  kty?: string;
  use?: string;
  n?: string;
  e?: string;
}

let jwksCache: { keys: GoogleJwk[]; expiresAt: number } | null = null;

async function fetchGoogleJwks(): Promise<GoogleJwk[]> {
  const now = Date.now();
  if (jwksCache && jwksCache.expiresAt > now) return jwksCache.keys;

  const response = await fetch(GOOGLE_JWKS_URL, {
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`Could not fetch Google signing keys (HTTP ${response.status})`);

  const payload = (await response.json()) as { keys?: unknown };
  const keys = Array.isArray(payload.keys)
    ? payload.keys.filter(
        (key): key is GoogleJwk =>
          Boolean(key) &&
          typeof key === "object" &&
          (key as GoogleJwk).kty === "RSA" &&
          typeof (key as GoogleJwk).kid === "string"
      )
    : [];
  if (keys.length === 0) throw new Error("Google signing keys response was empty");

  const maxAge = Number(response.headers.get("cache-control")?.match(/max-age=(\d+)/)?.[1] ?? 3600);
  jwksCache = {
    keys,
    expiresAt: now + Math.max(60, Math.min(maxAge, 24 * 60 * 60)) * 1000,
  };
  return keys;
}

export interface GoogleIdentity {
  sub: string;
  email: string;
  emailVerified: boolean;
  name: string;
  picture: string | null;
}

function decodeJwtPart(part: string): Record<string, unknown> {
  const json = Buffer.from(part, "base64url").toString("utf8");
  const parsed = JSON.parse(json) as unknown;
  if (!parsed || typeof parsed !== "object") throw new Error("Malformed Google ID token");
  return parsed as Record<string, unknown>;
}

/**
 * Verifies an ID token end-to-end. Throws a generic Error on any failure; the
 * caller never logs or returns the token material.
 */
export async function verifyGoogleIdToken(
  idToken: string,
  expectedNonce: string
): Promise<GoogleIdentity> {
  const config = googleOAuthConfig();
  if (!config.configured) throw new Error("Google sign-in is not configured");

  const parts = idToken.split(".");
  if (parts.length !== 3) throw new Error("Malformed Google ID token");

  let header: Record<string, unknown>;
  let claims: Record<string, unknown>;
  try {
    header = decodeJwtPart(parts[0]);
    claims = decodeJwtPart(parts[1]);
  } catch {
    throw new Error("Malformed Google ID token");
  }

  if (header.alg !== "RS256") throw new Error("Unexpected Google ID token algorithm");

  const keys = await fetchGoogleJwks();
  const kid = typeof header.kid === "string" ? header.kid : "";
  const jwk = keys.find((candidate) => candidate.kid === kid) ?? keys[0];

  let valid = false;
  try {
    const key = createPublicKey({
      key: jwk,
      format: "jwk",
    } as Parameters<typeof createPublicKey>[0]);
    valid = verifySignature(
      "RSA-SHA256",
      Buffer.from(`${parts[0]}.${parts[1]}`),
      key,
      Buffer.from(parts[2], "base64url")
    );
  } catch {
    valid = false;
  }
  if (!valid) throw new Error("Invalid Google ID token signature");

  const nowSeconds = Math.floor(Date.now() / 1000);
  const exp = Number(claims.exp);
  const iat = Number(claims.iat);
  if (!Number.isFinite(exp) || exp <= nowSeconds - CLOCK_SKEW_SECONDS) {
    throw new Error("Google ID token has expired");
  }
  if (!Number.isFinite(iat) || iat > nowSeconds + CLOCK_SKEW_SECONDS) {
    throw new Error("Google ID token is not valid yet");
  }

  const issuer = typeof claims.iss === "string" ? claims.iss : "";
  if (!GOOGLE_ISSUERS.has(issuer)) throw new Error("Unexpected Google ID token issuer");

  const audience = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!audience.includes(config.clientId)) {
    throw new Error("Google ID token audience mismatch");
  }
  const authorizedParty = typeof claims.azp === "string" ? claims.azp : null;
  if (Array.isArray(claims.aud) && audience.length > 1 && authorizedParty !== config.clientId) {
    throw new Error("Google ID token authorized party mismatch");
  }

  if (typeof claims.nonce !== "string" || claims.nonce !== expectedNonce) {
    throw new Error("Google ID token nonce mismatch");
  }

  const sub = typeof claims.sub === "string" ? claims.sub.trim() : "";
  const email = typeof claims.email === "string" ? normalizeEmail(claims.email) : "";
  if (!sub || !email) throw new Error("Google ID token is missing required claims");

  return {
    sub,
    email,
    emailVerified: claims.email_verified === true || claims.email_verified === "true",
    name: typeof claims.name === "string" ? claims.name : "",
    picture: typeof claims.picture === "string" ? claims.picture : null,
  };
}

export type GoogleSignInResult =
  | { ok: true; user: PublicUser }
  | {
      ok: false;
      code: "email_exists" | "account_blocked" | "email_unverified" | "invalid_identity";
      error: string;
    };

/**
 * Finds or creates the member account for a verified Google identity.
 *
 * Existing accounts are matched only by Google subject. A matching email with
 * no Google link is refused rather than silently linked, because the Google
 * email claim alone must never grant access to an existing password account.
 */
export async function signInWithGoogle(identity: GoogleIdentity): Promise<GoogleSignInResult> {
  if (!identity.emailVerified) {
    return {
      ok: false,
      code: "email_unverified",
      error: "Google has not verified this email address",
    };
  }
  if (!identity.sub || !identity.email) {
    return { ok: false, code: "invalid_identity", error: "Invalid Google identity" };
  }

  await ensureInitialized();
  const db = getDb();

  const existingBySub = await db.execute(
    "SELECT id FROM users WHERE google_sub = ? LIMIT 1",
    [identity.sub]
  );
  if (existingBySub.rows.length > 0) {
    const id = Number((existingBySub.rows[0] as Record<string, unknown>).id);
    const user = await findUserById(id);
    if (!user) {
      return { ok: false, code: "account_blocked", error: "This account is unavailable" };
    }
    await touchLastLogin(id);
    return { ok: true, user };
  }

  // Do not link by email automatically. The visitor must prove ownership of
  // the existing account with its password first.
  if (await emailIsTaken(identity.email)) {
    return {
      ok: false,
      code: "email_exists",
      error:
        "An account with this email already exists. Sign in with your password; Google linking is not automatic.",
    };
  }

  const name =
    sanitizeUserName(identity.name) || sanitizeUserName(identity.email.split("@")[0]) || "Member";
  // A Google-only account must never be usable with a password. Store an
  // unguessable random hash; there is no password to verify against it.
  const passwordHash = hashPassword(randomBytes(32).toString("hex"));

  try {
    const result = await db.execute(
      `INSERT INTO users
         (name, email, password_hash, is_active, google_sub, email_verified, created_at, updated_at)
       VALUES (?, ?, ?, 1, ?, 1, datetime('now'), datetime('now'))`,
      [name, identity.email, passwordHash, identity.sub]
    );
    const user = await findUserById(Number(result.lastInsertRowid));
    if (!user) {
      return { ok: false, code: "invalid_identity", error: "Could not create the account" };
    }
    await touchLastLogin(user.id);
    return { ok: true, user };
  } catch (error) {
    // Two concurrent callbacks for the same new identity: the unique index wins
    // and the loser re-reads the winner's row.
    if (isUniqueViolation(error)) {
      const retry = await db.execute(
        "SELECT id FROM users WHERE google_sub = ? LIMIT 1",
        [identity.sub]
      );
      if (retry.rows.length > 0) {
        const id = Number((retry.rows[0] as Record<string, unknown>).id);
        const user = await findUserById(id);
        if (user) {
          await touchLastLogin(id);
          return { ok: true, user };
        }
      }
      return {
        ok: false,
        code: "email_exists",
        error:
          "An account with this email already exists. Sign in with your password; Google linking is not automatic.",
      };
    }
    throw error;
  }
}

async function touchLastLogin(userId: number): Promise<void> {
  try {
    const db = getDb();
    await db.execute("UPDATE users SET last_login_at = datetime('now') WHERE id = ?", [userId]);
  } catch {
    // Best effort: a failed timestamp write must not fail a valid sign-in.
  }
}
