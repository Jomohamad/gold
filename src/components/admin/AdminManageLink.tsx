"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Settings2 } from "lucide-react";
import { useLanguage } from "@/contexts/language-context";
import { ADMIN_TOKEN_STORAGE_KEY } from "@/lib/admin-client-session";

/**
 * A floating shortcut from a public market page to the admin screen that manages
 * it.
 *
 * A token in localStorage is only a hint that an admin may be signed in; it says
 * nothing about the account's permissions. The button therefore asks the server
 * whether this session may open `href` and stays hidden unless the server says
 * yes. Guests and moderators without the required permission never see a link
 * they cannot use, and the destination itself is still guarded server-side.
 */
export function AdminManageLink({ href }: { href: string }) {
  const { lang } = useLanguage();
  const [allowed, setAllowed] = useState(false);

  useEffect(() => {
    let cancelled = false;

    const checkAccess = async () => {
      let token: string | null = null;
      try {
        token = localStorage.getItem(ADMIN_TOKEN_STORAGE_KEY);
      } catch {
        token = null;
      }
      if (!token) {
        if (!cancelled) setAllowed(false);
        return;
      }

      try {
        const response = await fetch(
          `/api/admin/access?path=${encodeURIComponent(href)}`,
          {
            headers: { Authorization: `Bearer ${token}` },
            credentials: "same-origin",
            cache: "no-store",
          }
        );
        const data = response.ok ? await response.json() : null;
        if (!cancelled) setAllowed(data?.allowed === true);
      } catch {
        if (!cancelled) setAllowed(false);
      }
    };

    void checkAccess();
    return () => {
      cancelled = true;
    };
  }, [href]);

  if (!allowed) return null;

  return (
    <Link
      href={href}
      className="fixed bottom-4 start-4 z-40 flex items-center gap-1.5 rounded-full border border-border bg-background/90 px-3 py-2 text-xs font-medium text-foreground shadow-lg backdrop-blur-md transition-colors hover:border-[var(--apple-steel)] hover:text-[var(--apple-blue)]"
      title={lang === "ar" ? "إدارة هذه الصفحة" : "Manage this page"}
    >
      <Settings2 className="size-3.5" />
      {lang === "ar" ? "إدارة في لوحة التحكم" : "Manage in admin"}
    </Link>
  );
}
