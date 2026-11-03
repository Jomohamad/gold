"use client";

import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Calculator,
  Heart,
  LayoutDashboard,
  LogOut,
  Settings2,
  UserPlus,
  Wallet,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ProfileAvatar } from "@/components/account/ProfileAvatar";
import { useLanguage } from "@/contexts/language-context";
import { useLogout, type AccountUser } from "@/hooks/use-user";

/**
 * The single account entry point in the header.
 *
 * Signed-in members get their wallet, dashboard, favourites, settings and a
 * secure sign-out in one keyboard-accessible menu; guests get a single
 * registration action (sign-in is linked from that page). The menu is rendered
 * as a native button trigger, so it works with a keyboard and on touch without
 * hover.
 */
export function AccountMenu({ user }: { user: AccountUser | null }) {
  const { lang } = useLanguage();
  const router = useRouter();
  const logout = useLogout();
  const isAr = lang === "ar";

  const go = (href: string) => () => router.push(href);

  if (!user) {
    // The public header exposes a single account action. Existing members reach
    // the sign-in form from the registration page (`/register` links to
    // `/login`), so two competing auth buttons never appear in the nav.
    return (
      <Button
        variant="outline"
        size="sm"
        className="gap-1.5 border-[var(--apple-blue)]/40 text-[var(--apple-blue)] hover:bg-secondary"
        aria-label={isAr ? "إنشاء حساب" : "Create account"}
        render={<Link href="/register" />}
      >
        <UserPlus className="size-4" />
        <span className="hidden sm:inline">{isAr ? "حساب جديد" : "Create account"}</span>
      </Button>
    );
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="sm"
            className="gap-1.5 px-1.5 text-muted-foreground hover:text-[var(--apple-blue)]"
            aria-label={isAr ? "قائمة الحساب" : "Account menu"}
            title={isAr ? "قائمة الحساب" : "Account menu"}
          />
        }
      >
        <ProfileAvatar name={user.name} src={user.avatar_url} className="size-7 rounded-full text-xs" />
        <span className="hidden max-w-28 truncate md:inline">{user.name}</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-56">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="flex flex-col gap-0.5 py-1.5">
            <span className="truncate text-sm font-semibold text-foreground">{user.name}</span>
            <span className="truncate text-[11px] font-normal text-muted-foreground" dir="ltr">
              {user.email}
            </span>
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={go("/account")} className="cursor-pointer gap-2 py-2">
          <LayoutDashboard className="size-4 text-[var(--apple-blue)]" />
          {isAr ? "لوحة حسابي" : "Account dashboard"}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={go("/account/profile")} className="cursor-pointer gap-2 py-2">
          <Settings2 className="size-4" />
          {isAr ? "الملف والإعدادات" : "Profile & settings"}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={go("/account#saved")} className="cursor-pointer gap-2 py-2">
          <Heart className="size-4" />
          {isAr ? "المفضلة والمثبتة" : "Favourites & pins"}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={go("/portfolio")} className="cursor-pointer gap-2 py-2">
          <Wallet className="size-4" />
          {isAr ? "محفظتي" : "My portfolio"}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={go("/calculators")} className="cursor-pointer gap-2 py-2">
          <Calculator className="size-4" />
          {isAr ? "الحاسبات" : "Calculators"}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          variant="destructive"
          className="cursor-pointer gap-2 py-2"
          disabled={logout.isPending}
          onClick={() => logout.mutate(undefined, { onSuccess: () => router.replace("/") })}
        >
          <LogOut className="size-4" />
          {isAr ? "تسجيل الخروج" : "Sign out"}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
