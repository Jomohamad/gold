import axios from "axios";
import { clearAdminSession } from "@/lib/admin-client-session";

// The panel has no separate /admin/login page: an unauthenticated visitor sees
// the sign-in form rendered by the admin shell at /admin.
const LOGIN_PATH = "/admin";

// Set by the admin shell before this module can trigger a redirect, so the
// session-expiry handler uses client-side navigation instead of a full page
// load.
let navigateToLogin: (() => void) | null = null;

export function onSessionExpired(handler: () => void) {
  navigateToLogin = handler;
}

// Only admin requests should be able to clear the admin token and bounce the
// visitor to the admin login. Public/member endpoints (prices, notifications,
// suggestions, community, ...) also use this client and may legitimately
// return 401 for guests; redirecting those to /admin/login would be wrong.
function isAdminSessionRequest(url?: string) {
  if (!url) return false;
  const path = url.split("?")[0];
  if (!path.startsWith("/admin")) return false;
  // A failed login must stay on the login form and show its own error.
  return path !== "/admin/login" && path !== "/admin/login/mfa";
}

const api = axios.create({
  baseURL: "/api",
  headers: {
    "Content-Type": "application/json",
  },
});

api.interceptors.request.use((config) => {
  if (typeof window !== "undefined") {
    const token = localStorage.getItem("admin_token");
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response) {
      console.error("[API Error]", {
        status: error.response.status,
        url: error.config?.url ?? error.message,
        method: error.config?.method ?? "unknown",
        responseBody: JSON.stringify(error.response.data).substring(0, 500),
        message: error.message,
        timestamp: new Date().toISOString(),
      });
      if (error.response.status === 401 && isAdminSessionRequest(error.config?.url)) {
        if (typeof window !== "undefined") {
          void clearAdminSession();
          // `navigateToLogin` is registered by the admin shell. The
          // hard-navigation fallback only runs before it mounts, when no
          // React router exists yet.
          if (navigateToLogin) {
            navigateToLogin();
          } else {
            window.location.replace(LOGIN_PATH);
          }
        }
      }
    } else if (error.request) {
      console.error("[API Error] No response received:", {
        url: error.config?.url ?? error.message,
        method: error.config?.method ?? "unknown",
        message: error.message,
        timestamp: new Date().toISOString(),
      });
    }
    return Promise.reject(error);
  }
);

export default api;
