/**
 * The admin session token is kept in localStorage by the panel (it is sent as a
 * Bearer token to the API) and mirrored in this httpOnly cookie. The cookie is
 * what lets the server-side proxy verify and authorise an admin PAGE request
 * before any admin UI is rendered, which localStorage alone cannot do.
 */
export const ADMIN_COOKIE_NAME = "admin_token";

/** Matches the JWT expiry issued by generateToken(). */
export const ADMIN_SESSION_MAX_AGE = 24 * 60 * 60;

export function adminCookieOptions(maxAge: number = ADMIN_SESSION_MAX_AGE) {
  return {
    httpOnly: true,
    sameSite: "strict" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge,
  };
}
