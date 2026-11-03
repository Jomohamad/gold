const ADMIN_TOKEN_STORAGE_KEY = "admin_token";

/**
 * Clears both halves of an admin session: the localStorage bearer token and the
 * httpOnly cookie that authorises server-rendered admin pages.
 *
 * The cookie cannot be removed from JavaScript, so it has to be cleared by the
 * server. Awaiting is optional: callers that are about to navigate should await
 * so the logout request is not cancelled by the navigation.
 */
export async function clearAdminSession(): Promise<void> {
  if (typeof window === "undefined") return;

  try {
    localStorage.removeItem(ADMIN_TOKEN_STORAGE_KEY);
  } catch {
    // Storage can be unavailable in private modes; the cookie still gets cleared.
  }

  try {
    await fetch("/api/admin/logout", {
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
    });
  } catch {
    // A failed logout request must not trap the user in the panel. The proxy
    // verifies the token on every admin page load and the JWT still expires.
  }
}

export { ADMIN_TOKEN_STORAGE_KEY };
