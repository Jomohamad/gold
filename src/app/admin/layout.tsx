"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import {
  DollarSign,
  Megaphone,
  Newspaper,
  LayoutGrid,
  Languages,
  Puzzle,
  Settings,
  LogOut,
  Menu,
  X,
  Shield,
  Eye,
  EyeOff,
  Globe,
  FileText,
  Calculator,
  Store,
  MessagesSquare,
  Lightbulb,
  KeyRound,
  BarChart3,
  ScrollText,
  Inbox,
  Users,
  HelpCircle,
  LineChart,
  Bell,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAdminLogin, useAdminMfaLogin, useGoldPrices } from "@/hooks/use-gold";
import { useLanguage } from "@/contexts/language-context";
import { TurnstileWidget } from "@/components/turnstile/TurnstileWidget";
import { cn } from "@/lib/utils";
import { onSessionExpired } from "@/lib/api";
import type { AdminPermission } from "@/lib/admin-permissions";
import { AdminAccessProvider, useAdminAccess } from "./access-context";

interface AdminNavItem {
  href: string;
  labelKey: string;
  icon: React.ComponentType<{ className?: string }>;
  /** When set, the entry is hidden while this settings flag is "0". */
  setting?: string;
  /** Permission a moderator must hold to see this entry (owner bypasses). */
  permission?: AdminPermission;
  /** Owner-only page (e.g. moderator management). */
  ownerOnly?: boolean;
}

const NAV_GROUPS: { labelKey: string; items: AdminNavItem[] }[] = [
  {
    labelKey: "admin.nav.groupContent",
    items: [
      { href: "/admin/announcements", labelKey: "admin.nav.announcements", icon: Megaphone, permission: "announcements" },
      { href: "/admin/notifications", labelKey: "admin.nav.notifications", icon: Bell, permission: "announcements" },
      { href: "/admin/news", labelKey: "admin.nav.news", icon: Newspaper, permission: "news" },
      { href: "/admin/sections", labelKey: "admin.nav.sections", icon: LayoutGrid, permission: "sections" },
      { href: "/admin/blocks", labelKey: "admin.nav.blocks", icon: Puzzle, permission: "blocks" },
    ],
  },
  {
    labelKey: "admin.nav.groupPages",
    items: [
      { href: "/admin/pages", labelKey: "admin.nav.pages", icon: FileText, permission: "pages" },
      { href: "/admin/market", labelKey: "admin.nav.market", icon: LineChart, permission: "pages" },
      { href: "/admin/faq", labelKey: "admin.nav.faq", icon: HelpCircle, permission: "faq" },
      { href: "/admin/calculators", labelKey: "admin.nav.calculators", icon: Calculator, permission: "calculators" },
    ],
  },
  {
    labelKey: "admin.nav.groupStore",
    items: [{ href: "/admin/stores", labelKey: "admin.nav.stores", icon: Store, permission: "stores" }],
  },
  {
    labelKey: "admin.nav.groupPrices",
    items: [{ href: "/admin/prices", labelKey: "admin.nav.prices", icon: DollarSign, permission: "prices" }],
  },
  {
    labelKey: "admin.nav.groupCommunity",
    items: [
      { href: "/admin/community", labelKey: "admin.nav.community", icon: MessagesSquare, permission: "community" },
      { href: "/admin/suggestions", labelKey: "admin.nav.suggestions", icon: Lightbulb, permission: "suggestions" },
    ],
  },
  {
    labelKey: "admin.nav.groupManagement",
    items: [
      { href: "/admin/translations", labelKey: "admin.nav.translations", icon: Languages, permission: "translations" },
      { href: "/admin/settings", labelKey: "admin.nav.settings", icon: Settings, permission: "settings" },
    ],
  },
  {
    labelKey: "admin.nav.groupInsights",
    items: [
      { href: "/admin/analytics", labelKey: "admin.nav.analytics", icon: BarChart3, setting: "admin_analytics_enabled", permission: "analytics" },
      { href: "/admin/security/access-log", labelKey: "admin.nav.accessLog", icon: ScrollText, permission: "securityLog" },
      { href: "/admin/security/password-requests", labelKey: "admin.nav.passwordRequests", icon: Inbox, ownerOnly: true },
    ],
  },
  {
    labelKey: "admin.nav.groupSecurity",
    items: [
      { href: "/admin/security/change-password", labelKey: "admin.nav.changePassword", icon: KeyRound },
      { href: "/admin/security/mfa", labelKey: "admin.nav.mfa", icon: Shield },
      { href: "/admin/users", labelKey: "admin.nav.users", icon: Users, permission: "users" },
      { href: "/admin/security/accounts", labelKey: "admin.nav.adminAccounts", icon: Users, ownerOnly: true },
    ],
  },
];

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [authenticated, setAuthenticated] = useState<boolean | null>(null);
  const { lang } = useLanguage();

  useEffect(() => {
    const id = setTimeout(() => {
      const token = localStorage.getItem("admin_token");
      setAuthenticated(!!token);
    }, 0);
    return () => clearTimeout(id);
  }, []);

  useEffect(() => {
    onSessionExpired(() => setAuthenticated(false));
  }, []);

  const handleLogout = () => {
    localStorage.removeItem("admin_token");
    setAuthenticated(false);
  };

  if (authenticated === null) {
    return (
      <div dir={lang === "ar" ? "rtl" : "ltr"} className="flex min-h-screen items-center justify-center bg-background">
        <div className="size-8 animate-spin rounded-full border-2 border-border border-t-[#FBBF24]" />
      </div>
    );
  }

  if (!authenticated) {
    return (
      <AdminAccessProvider enabled={false}>
        <LoginForm onSuccess={() => setAuthenticated(true)} />
      </AdminAccessProvider>
    );
  }

  return (
    <AdminAccessProvider enabled={true}>
      <AdminShell onLogout={handleLogout}>{children}</AdminShell>
    </AdminAccessProvider>
  );
}

function AdminShell({
  onLogout,
  children,
}: {
  onLogout: () => void;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { lang, t, setLang } = useLanguage();
  const { access, loading, blocked } = useAdminAccess();

  useEffect(() => {
    router.refresh();
    // Deliberately runs back to back with a session expiry so the panel always
    // shows the latest access verdict for the current route.
  }, [pathname, router]);

  return (
    <div dir={lang === "ar" ? "rtl" : "ltr"} className="flex h-screen overflow-hidden bg-background">
      <Sidebar
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        onLogout={onLogout}
      />
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <header className="z-30 flex h-14 shrink-0 items-center gap-4 border-b border-border bg-background/80 px-4 backdrop-blur-md sm:px-6">
          <Button variant="ghost" size="icon" className="sm:hidden" onClick={() => setSidebarOpen(true)}>
            <Menu className="size-5" />
          </Button>
          <div className="flex items-center gap-2">
            <div className="flex size-7 items-center justify-center rounded-lg bg-[#FBBF24]/10">
              <Shield className="size-4 text-[#FBBF24]" />
            </div>
            <span className="text-sm font-semibold text-foreground">{t("admin.headerTitle")}</span>
          </div>
          <Button
            variant="ghost"
            size="sm"
            className="ms-auto gap-1.5"
            onClick={() => setLang(lang === "ar" ? "en" : "ar")}
          >
            <Globe className="size-4" />
            {lang === "ar" ? "English" : "العربية"}
          </Button>
        </header>
        <main className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
          {loading && !access ? (
            <div className="flex h-full items-center justify-center">
              <div className="size-8 animate-spin rounded-full border-2 border-border border-t-[#FBBF24]" />
            </div>
          ) : blocked ? (
            <AccessDenied />
          ) : (
            <AnimatePresence mode="wait">
              <motion.div
                key={pathname}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.2 }}
              >
                {children}
              </motion.div>
            </AnimatePresence>
          )}
        </main>
      </div>
    </div>
  );
}

function AccessDenied() {
  const { t } = useLanguage();
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
      <div className="flex size-14 items-center justify-center rounded-2xl bg-destructive/10">
        <Shield className="size-7 text-destructive" />
      </div>
      <div>
        <p className="text-base font-semibold text-foreground">{t("admin.accessDenied.title")}</p>
        <p className="mt-1 max-w-sm text-sm text-muted-foreground">
          {t("admin.accessDenied.description")}
        </p>
      </div>
    </div>
  );
}

interface AdminLoginStepData {
  challengeId: string;
  mfaEnrolled: boolean;
  secret?: string;
  otpauthUri?: string;
  recoveryCodes?: string[];
  email?: string;
  role?: string;
}

function LoginForm({ onSuccess }: { onSuccess: () => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState("");
  const [mfaStep, setMfaStep] = useState<"login" | "code">("login");
  const [mfaData, setMfaData] = useState<AdminLoginStepData | null>(null);
  const [mfaCode, setMfaCode] = useState("");
  const turnstileConfigured = Boolean(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY);
  const login = useAdminLogin();
  const mfaLogin = useAdminMfaLogin();
  const { lang, t } = useLanguage();

  const handleVerify = (token: string) => setTurnstileToken(token);
  const handleVerifyExpire = () => setTurnstileToken("");

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (login.isPending || mfaLogin.isPending) return;

    if (mfaStep === "code" && mfaData) {
      setMfaCode("");
      mfaLogin.mutate(
        { challengeId: mfaData.challengeId, code: mfaCode },
        { onSuccess }
      );
      return;
    }

    if (turnstileConfigured) setTurnstileToken("");
    login.mutate(
      { email, password, turnstileToken },
      {
        onSuccess: (data) => {
          if (data.mfaRequired) {
            setMfaStep("code");
            setMfaData({
              challengeId: data.challengeId,
              mfaEnrolled: Boolean(data.mfaEnrolled),
              secret: data.secret,
              otpauthUri: data.otpauthUri,
              recoveryCodes: data.recoveryCodes,
              email: data.email,
              role: data.role,
            });
          } else {
            onSuccess();
          }
        },
        onSettled: () => {
          if (turnstileConfigured && mfaStep === "login") setTurnstileToken("");
        },
      }
    );
  };

  const goingBack = () => {
    setMfaStep("login");
    setMfaData(null);
    setMfaCode("");
  };

  const submitDisabled = login.isPending || mfaLogin.isPending;

  const isTurnstileError =
    mfaStep === "login" &&
    turnstileConfigured &&
    !login.isPending &&
    login.isError &&
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (login.error as any)?.response?.status === 403;

  return (
    <div dir={lang === "ar" ? "rtl" : "ltr"} className="flex min-h-screen items-center justify-center bg-background p-4">
      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.3 }}
      >
        <Card className="w-full max-w-sm border-border/50 bg-card/50 backdrop-blur-sm">
          <CardHeader className="text-center">
            <div className="mx-auto mb-3 flex size-12 items-center justify-center rounded-2xl bg-[#FBBF24]/10">
              <Shield className="size-6 text-[#FBBF24]" />
            </div>
            <CardTitle className="text-lg">
              {mfaStep === "code" ? t("admin.mfa.title") : t("admin.login.title")}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {mfaStep === "login" ? (
              <form onSubmit={handleSubmit} className="flex flex-col gap-4">
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-muted-foreground">{t("admin.login.email")}</label>
                  <Input
                    type="email"
                    placeholder="admin@gold.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    className="h-9"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-muted-foreground">{t("admin.login.password")}</label>
                  <div className="relative">
                    <Input
                      type={showPassword ? "text" : "password"}
                      placeholder="••••••••"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                      className="h-9 pe-9"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute end-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    >
                      {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                    </button>
                  </div>
                </div>

                {turnstileConfigured && (
                  <div className="flex justify-center">
                    <TurnstileWidget
                      onVerify={handleVerify}
                      onExpire={handleVerifyExpire}
                      language={lang}
                    />
                  </div>
                )}

                {isTurnstileError && (
                  <p className="text-xs text-destructive" role="alert">
                    {t("admin.login.verification")}
                  </p>
                )}
                {login.isError && !isTurnstileError && (
                  <p className="text-xs text-destructive" role="alert">
                    {(login.error as Error)?.message || t("admin.login.invalid")}
                  </p>
                )}

                <Button
                  type="submit"
                  disabled={submitDisabled}
                  className="mt-1 h-9 w-full bg-[#FBBF24] text-black hover:bg-[#F59E0B] font-semibold"
                >
                  {login.isPending ? (
                    <div className="size-4 animate-spin rounded-full border-2 border-black/20 border-t-black" />
                  ) : (
                    t("admin.login.signIn")
                  )}
                </Button>
              </form>
            ) : (
              <form onSubmit={handleSubmit} className="flex flex-col gap-4">
                {mfaData && !mfaData.mfaEnrolled && (
                  <div className="flex flex-col gap-2 rounded-lg border border-border/60 p-3 text-xs">
                    <p className="text-foreground">{t("admin.mfa.enrollTitle")}</p>
                    <p className="text-muted-foreground">{t("admin.mfa.enrollHint")}</p>
                    <p className="mt-1 text-muted-foreground">{t("admin.mfa.manualSetup")}</p>
                    <div className="break-all rounded bg-muted/60 p-2 font-mono text-[0.7rem] text-foreground">
                      {mfaData.secret}
                    </div>
                    <div className="break-all rounded bg-muted/60 p-2 font-mono text-[0.7rem] text-muted-foreground">
                      {mfaData.otpauthUri}
                    </div>
                    {mfaData.recoveryCodes && mfaData.recoveryCodes.length > 0 && (
                      <>
                        <p className="mt-1 font-medium text-foreground">{t("admin.mfa.recoveryLabel")}</p>
                        <div className="grid grid-cols-2 gap-1 font-mono text-[0.7rem] text-foreground">
                          {mfaData.recoveryCodes.map((rc) => (
                            <span key={rc} className="rounded bg-muted/60 p-1">
                              {rc.slice(0, 4)}-{rc.slice(4, 8)}-{rc.slice(8)}
                            </span>
                          ))}
                        </div>
                      </>
                    )}
                  </div>
                )}

                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-muted-foreground">{t("admin.mfa.code")}</label>
                  <Input
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    placeholder="123456"
                    value={mfaCode}
                    onChange={(e) => setMfaCode(e.target.value)}
                    required
                    pattern="[0-9]{4,10}"
                    className="h-9"
                  />
                </div>

                {mfaLogin.isError && (
                  <p className="text-xs text-destructive" role="alert">
                    {(mfaLogin.error as Error)?.message || t("admin.mfa.error")}
                  </p>
                )}

                <Button
                  type="submit"
                  disabled={submitDisabled}
                  className="mt-1 h-9 w-full bg-[#FBBF24] text-black hover:bg-[#F59E0B] font-semibold"
                >
                  {mfaLogin.isPending ? (
                    <div className="size-4 animate-spin rounded-full border-2 border-black/20 border-t-black" />
                  ) : (
                    t("admin.mfa.verify")
                  )}
                </Button>
                <button
                  type="button"
                  onClick={goingBack}
                  className="text-xs text-muted-foreground hover:text-foreground"
                >
                  {t("admin.mfa.back")}
                </button>
              </form>
            )}
          </CardContent>
        </Card>
      </motion.div>
    </div>
  );
}

function Sidebar({
  open,
  onClose,
  onLogout,
}: {
  open: boolean;
  onClose: () => void;
  onLogout: () => void;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { lang: sidebarLang, t } = useLanguage();
  const { data: priceData } = useGoldPrices();
  const { isOwner, hasPermission } = useAdminAccess();

  // Sections the owner switched off from /admin/pages are removed from the
  // navigation, and links the signed-in moderator cannot open are hidden too.
  // The server still refuses the API and the page itself, so this is
  // convenience rather than the protection.
  const navGroups = NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => {
      if (item.ownerOnly && !isOwner) return false;
      if (item.permission && !hasPermission(item.permission)) return false;
      return !item.setting || (priceData?.settings?.[item.setting] ?? "1") !== "0";
    }),
  })).filter((group) => group.items.length > 0);

  const handleLogout = () => {
    onLogout();
    router.refresh();
  };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-card/50 backdrop-blur-md border-s border-border">
      <div className="flex h-14 items-center justify-between border-b border-border px-4">
        <div className="flex items-center gap-2">
          <div className="flex size-7 items-center justify-center rounded-lg bg-[#FBBF24]">
            <span className="text-xs font-bold text-black">G</span>
          </div>
          <span className="text-sm font-bold text-foreground">{t("admin.brand")}</span>
        </div>
        <Button variant="ghost" size="icon-sm" className="sm:hidden" onClick={onClose}>
          <X className="size-4" />
        </Button>
      </div>

<nav className="min-h-0 flex-1 space-y-1 overflow-y-auto p-3">
          {hasPermission("dashboard") && (
            <Link
              href="/admin"
              onClick={onClose}
              className={cn(
                "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                pathname === "/admin"
                  ? "bg-[#FBBF24]/10 text-[#FBBF24]"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground"
              )}
            >
              <Shield className="size-4" />
              {t("admin.nav.dashboard")}
            </Link>
          )}
          {navGroups.map((group) => (
            <div key={group.labelKey} className="pt-3">
              <p className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground/60">
                {t(group.labelKey)}
              </p>
              <div className="space-y-1">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = pathname.startsWith(item.href);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={onClose}
                      className={cn(
                        "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                        active
                          ? "bg-[#FBBF24]/10 text-[#FBBF24]"
                          : "text-muted-foreground hover:bg-muted hover:text-foreground"
                      )}
                    >
                      <Icon className="size-4" />
                      {t(item.labelKey)}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

      <div className="border-t border-border p-3">
        <button
          onClick={handleLogout}
          className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
        >
          <LogOut className="size-4" />
          {t("admin.logout")}
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop sidebar */}
      <aside className="hidden w-60 shrink-0 border-s border-border sm:block">{sidebarContent}</aside>

      {/* Mobile sidebar */}
      <AnimatePresence>
        {open && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-40 bg-black/50 sm:hidden"
              onClick={onClose}
            />
            <motion.aside
              initial={{ x: sidebarLang === "ar" ? "-100%" : "100%" }}
              animate={{ x: 0 }}
              exit={{ x: sidebarLang === "ar" ? "-100%" : "100%" }}
              transition={{ type: "spring", damping: 25, stiffness: 200 }}
              className="fixed inset-y-0 end-0 z-50 w-60 sm:hidden"
            >
              {sidebarContent}
            </motion.aside>
          </>
        )}
      </AnimatePresence>
    </>
  );
}
