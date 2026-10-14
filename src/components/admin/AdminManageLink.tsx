"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Settings2 } from "lucide-react";
import { useLanguage } from "@/contexts/language-context";

/**
 * A floating shortcut shown only to a signed-in admin, so the Owner can jump
 * from a public market page straight to the admin hub that manages it. The
 * admin token is a client-side hint only: the destination re-authenticates and
 * re-checks permissions server-side, so this never grants access by itself.
 */
export function AdminManageLink({ href }: { href: string }) {
  const { lang } = useLanguage();
  const [isAdmin, setIsAdmin] = useState(false);

  useEffect(() => {
    const id = setTimeout(() => {
      try {
        setIsAdmin(!!localStorage.getItem("admin_token"));
      } catch {
        setIsAdmin(false);
      }
    }, 0);
    return () => clearTimeout(id);
  }, []);

  if (!isAdmin) return null;

  return (
    <Link
      href={href}
      className="fixed bottom-4 start-4 z-40 flex items-center gap-1.5 rounded-full border border-[#FBBF24]/40 bg-background/95 px-3 py-1.5 text-xs font-semibold text-[#FBBF24] shadow-lg backdrop-blur transition-colors hover:bg-[#FBBF24]/10"
      dir={lang === "ar" ? "rtl" : "ltr"}
    >
      <Settings2 className="size-3.5" />
      {lang === "ar" ? "إدارة في لوحة التحكم" : "Manage in admin"}
    </Link>
  );
}
