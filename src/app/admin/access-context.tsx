"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { usePathname } from "next/navigation";
import api from "@/lib/api";
import type { AdminPermission } from "@/lib/admin-permissions";

export type AdminRoleName = "owner" | "moderator";

interface SessionInfo {
  role: AdminRoleName;
  email: string;
  permissions: string[];
}

export interface AdminAccessInfo {
  path: string;
  role: AdminRoleName;
  email: string;
  permissions: string[];
  allowed: boolean;
  permission: AdminPermission | null;
}

interface AdminAccessContextValue {
  /** Access verdict for the current route, or null before its first fetch. */
  access: AdminAccessInfo | null;
  session: SessionInfo | null;
  loading: boolean;
  blocked: boolean;
  isOwner: boolean;
  hasPermission: (permission: AdminPermission) => boolean;
}

const AdminAccessContext = createContext<AdminAccessContextValue | null>(null);

/**
 * Resolves the signed-in account's page access from the server on mount and on
 * every navigation. The verdict is purely informational for the UI (menu,
 * 403 screen, dashboard panels); the server still enforces every API call.
 *
 * `loading`/`blocked` are derived state (in-memory, no stored copies), so the
 * effect below only ever writes state from async callbacks.
 */
export function AdminAccessProvider({
  enabled,
  children,
}: {
  enabled: boolean;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [access, setAccess] = useState<AdminAccessInfo | null>(null);
  const [session, setSession] = useState<SessionInfo | null>(null);

  useEffect(() => {
    if (!enabled) return;

    let cancelled = false;

    api
      .get(`/admin/access?path=${encodeURIComponent(pathname)}`)
      .then((res) => {
        if (cancelled) return;
        const data = res.data as Omit<AdminAccessInfo, "path">;
        setAccess({ path: pathname, ...data });
        setSession({ role: data.role, email: data.email, permissions: data.permissions });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        // A 401 is handled globally by the api interceptor (drops token, goes to
        // login, and this provider unmounts). A 403 means the account itself is
        // barred (suspended / disabled), so the shell must show AccessDenied.
        // Any other failure marks the current path checked-as-allowed on the UI
        // only, so the shell does not spin forever - the server still refuses
        // the underlying APIs.
        const status = (error as { response?: { status?: number } })?.response?.status;
        if (status === 403) {
          setAccess((current) => ({
            path: pathname,
            role: current?.role ?? "moderator",
            email: current?.email ?? "",
            permissions: [],
            allowed: false,
            permission: null,
          }));
        } else {
          setAccess((current) => ({
            path: pathname,
            role: current?.role ?? "moderator",
            email: current?.email ?? "",
            permissions: current?.permissions ?? [],
            allowed: true,
            permission: null,
          }));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [enabled, pathname]);

  const isOwner = session?.role === "owner";

  const hasPermission = useCallback(
    (permission: AdminPermission) =>
      isOwner || (session?.permissions.includes(permission) ?? false),
    [isOwner, session]
  );

  const value = useMemo(() => {
    const loading = enabled && (access === null || access.path !== pathname);
    const blocked = !loading && access !== null && !access.allowed;
    return { access, session, loading, blocked, isOwner, hasPermission };
  }, [access, session, pathname, enabled, isOwner, hasPermission]);

  return <AdminAccessContext.Provider value={value}>{children}</AdminAccessContext.Provider>;
}

export function useAdminAccess(): AdminAccessContextValue {
  const ctx = useContext(AdminAccessContext);
  if (!ctx) {
    throw new Error("useAdminAccess must be used within <AdminAccessProvider>");
  }
  return ctx;
}