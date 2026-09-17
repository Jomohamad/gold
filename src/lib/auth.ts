import jwt from "jsonwebtoken";
import { getSetting, setSetting } from "./db";
import { hashPassword, verifyPassword, generateNonce } from "./password";

const JWT_SECRET = process.env.JWT_SECRET || "";

if (!JWT_SECRET) {
  throw new Error(
    "JWT_SECRET is not configured. Authentication is disabled because signing tokens with a predictable, hardcoded secret is unsafe. Set JWT_SECRET in the environment."
  );
}
const TOKEN_EXPIRY = "24h";

export interface JwtPayload {
  email: string;
  role: "admin";
  nonce?: string;
  iat?: number;
  exp?: number;
}

export function generateToken(email: string, nonce = ""): string {
  return jwt.sign({ email, role: "admin", nonce } as JwtPayload, JWT_SECRET, {
    expiresIn: TOKEN_EXPIRY,
  });
}

export function verifyToken(token: string): JwtPayload | null {
  try {
    return jwt.verify(token, JWT_SECRET) as JwtPayload;
  } catch {
    return null;
  }
}

/**
 * Validates admin credentials. Prefers the persisted password hash stored in
 * the settings table (set via the admin "Change Password" flow) and falls back
 * to the ADMIN_PASSWORD environment variable so the initial login keeps
 * working until the admin changes the password.
 */
export async function checkAdminCredentials(
  email: string,
  password: string
): Promise<boolean> {
  const adminEmail = process.env.ADMIN_EMAIL;
  if (email !== adminEmail) return false;

  try {
    const storedHash = await getSetting("admin_password_hash");
    if (storedHash) {
      return verifyPassword(password, storedHash);
    }
  } catch {
    // Fall through to the environment variable path below.
  }

  const adminPassword = process.env.ADMIN_PASSWORD;
  return password === adminPassword;
}

/**
 * Persists a new admin password as a salted hash in the settings table and
 * rotates the token nonce so every previously-issued session is revoked.
 */
export async function updateAdminPassword(newPassword: string): Promise<void> {
  await setSetting("admin_password_hash", hashPassword(newPassword));
  await setSetting("security_token_nonce", generateNonce());
}

export function getAdminEmail(): string {
  return process.env.ADMIN_EMAIL || "";
}