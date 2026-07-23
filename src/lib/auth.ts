import jwt from "jsonwebtoken";

const JWT_SECRET = process.env.JWT_SECRET || "fallback-secret-key";
const TOKEN_EXPIRY = "24h";

export interface JwtPayload {
  email: string;
  role: "admin";
  iat?: number;
  exp?: number;
}

export function generateToken(email: string): string {
  return jwt.sign({ email, role: "admin" } as JwtPayload, JWT_SECRET, {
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

export function checkAdminCredentials(
  email: string,
  password: string
): boolean {
  const adminEmail = process.env.ADMIN_EMAIL;
  const adminPassword = process.env.ADMIN_PASSWORD;
  return email === adminEmail && password === adminPassword;
}

export function getAdminEmail(): string {
  return process.env.ADMIN_EMAIL || "";
}
