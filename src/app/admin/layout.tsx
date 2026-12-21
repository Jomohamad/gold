"use client";

import { useState, useEffect, useMemo, useRef } from "react";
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
  Mail,
  KeyRound,
  BarChart3,
  ScrollText,
  Inbox,
  Users,
  HelpCircle,
  LineChart,
  Bell,
  Home,
  ChevronDown,
  ChevronRight,
  ChevronLeft,
  Search,
  Factory,
  Scale,
  PanelBottom,
  Bot,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { BrandLogo } from "@/components/layout/BrandLogo";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAdminLogin, useAdminMfaLogin, useGoldPrices } from "@/hooks/use-gold";
import { useAdminBadges } from "@/hooks/use-admin-insights";
import { useLanguage } from "@/contexts/language-context";
import { getTranslation } from "@/lib/translations";
import { TurnstileWidget } from "@/components/turnstile/TurnstileWidget";
import { cn } from "@/lib/utils";
import { onSessionExpired } from "@/lib/api";
import { clearAdminSession } from "@/lib/admin-client-session";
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
    labelKey: "admin.nav.groupDashboard",
    items: [
      { href: "/admin", labelKey: "admin.nav.dashboard", icon: Home, permission: "dashboard" },
    ],
  },
  {
    labelKey: "admin.nav.groupContent",
    items: [
      { href: "/admin/news", labelKey: "admin.nav.news", icon: Newspaper, permission: "news" },
      { href: "/admin/announcements", labelKey: "admin.nav.announcements", icon: Megaphone, permission: "announcements" },
      { href: "/admin/notifications", labelKey: "admin.nav.notifications", icon: Bell, permission: "announcements" },
      { href: "/admin/sections", labelKey: "admin.nav.sections", icon: LayoutGrid, permission: "sections" },
      { href: "/admin/blocks", labelKey: "admin.nav.blocks", icon: Puzzle, permission: "blocks" },
      { href: "/admin/pages", labelKey: "admin.nav.pages", icon: FileText, permission: "pages" },
      { href: "/admin/faq", labelKey: "admin.nav.faq", icon: HelpCircle, permission: "faq" },
      { href: "/admin/footer", labelKey: "admin.nav.footer", icon: PanelBottom, ownerOnly: true },
    ],
  },
  {
    labelKey: "admin.nav.groupPrices",
    items: [
      { href: "/admin/prices", labelKey: "admin.nav.prices", icon: DollarSign, permission: "prices" },
      { href: "/admin/market", labelKey: "admin.nav.market", icon: LineChart, permission: "market" },
      { href: "/admin/calculators", labelKey: "admin.nav.calculators", icon: Calculator, permission: "calculators" },
      { href: "/admin/manufacturers", labelKey: "admin.nav.manufacturers", icon: Factory, permission: "prices" },
    ],
  },
  {
    labelKey: "admin.nav.groupStore",
    items: [{ href: "/admin/stores", labelKey: "admin.nav.stores", icon: Store, permission: "stores" }],
  },
  {
    labelKey: "admin.nav.groupCommunity",
    items: [
      { href: "/admin/community", labelKey: "admin.nav.community", icon: MessagesSquare, permission: "community" },
      { href: "/admin/suggestions", labelKey: "admin.nav.suggestions", icon: Lightbulb, permission: "suggestions" },
      { href: "/admin/contact", labelKey: "admin.nav.contact", icon: Mail, permission: "contact" },
    ],
  },
  {
    labelKey: "admin.nav.groupAutomation",
    items: [
      { href: "/admin/automation", labelKey: "admin.nav.automationOverview", icon: Bot, permission: "automation" },
      { href: "/admin/automation/queue", labelKey: "admin.nav.automationQueue", icon: Inbox, permission: "automation" },
      { href: "/admin/automation/faq", labelKey: "admin.nav.automationFaq", icon: HelpCircle, permission: "faq" },
      { href: "/admin/automation/settings", labelKey: "admin.nav.automationSettings", icon: Settings, permission: "automation" },
      { href: "/admin/automation/audit", labelKey: "admin.nav.automationAudit", icon: ScrollText, permission: "automation" },
    ],
  },
  {
    labelKey: "admin.nav.groupUsersSecurity",
    items: [
      { href: "/admin/users", labelKey: "admin.nav.users", icon: Users, permission: "users" },
      { href: "/admin/security/accounts", labelKey: "admin.nav.adminAccounts", icon: Users, ownerOnly: true },
      { href: "/admin/security/access-log", labelKey: "admin.nav.accessLog", icon: ScrollText, permission: "securityLog" },
      { href: "/admin/security/password-requests", labelKey: "admin.nav.passwordRequests", icon: Inbox, ownerOnly: true },
      { href: "/admin/security/mfa", labelKey: "admin.nav.mfa", icon: Shield },
      { href: "/admin/security/change-password", labelKey: "admin.nav.changePassword", icon: KeyRound },
    ],
  },
  {
    labelKey: "admin.nav.groupInsights",
    items: [
      { href: "/admin/analytics", labelKey: "admin.nav.analytics", icon: BarChart3, setting: "admin_analytics_enabled", permission: "analytics" },
    ],
  },
  {
    labelKey: "admin.nav.groupSettings",
    items: [
      { href: "/admin/translations", labelKey: "admin.nav.translations", icon: Languages, permission: "translations" },
      { href: "/admin/zakat", labelKey: "admin.nav.zakat", icon: Scale, permission: "settings" },
      { href: "/admin/settings", labelKey: "admin.nav.settings", icon: Settings, permission: "settings" },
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
    void clearAdminSession();
    setAuthenticated(false);
  };

  if (authenticated === null) {
    return (
      <div dir={lang === "ar" ? "rtl" : "ltr"} className="flex min-h-dvh flex-col items-center justify-center gap-5 bg-background">
        <BrandLogo className="h-14 p-2" priority />
        <div className="size-8 animate-spin rounded-full border-2 border-border border-t-[var(--apple-pricing-blue)]" />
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
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const { lang, t, setLang } = useLanguage();
  const { access, loading, blocked } = useAdminAccess();

  useEffect(() => {
    const id = setTimeout(() => {
      try {
        setSidebarCollapsed(localStorage.getItem("admin_sidebar_collapsed") === "1");
      } catch {}
    }, 0);
    return () => clearTimeout(id);
  }, []);

  const toggleSidebarCollapsed = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("admin_sidebar_collapsed", next ? "1" : "0");
      } catch {}
      return next;
    });
  };

  useEffect(() => {
    router.refresh();
    // Deliberately runs back to back with a session expiry so the panel always
    // shows the latest access verdict for the current route.
  }, [pathname, router]);

  return (
    <div dir={lang === "ar" ? "rtl" : "ltr"} className="flex h-dvh overflow-hidden bg-background">
      <Sidebar
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        onLogout={onLogout}
        collapsed={sidebarCollapsed}
        onToggleCollapse={toggleSidebarCollapsed}
      />
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <header className="z-30 flex h-16 shrink-0 items-center gap-4 border-b border-border bg-background/85 px-4 backdrop-blur-xl sm:px-6">
          <Button
            variant="ghost"
            size="icon"
            className="sm:hidden"
            onClick={() => setSidebarOpen(true)}
            aria-label={t("admin.sidebar.open")}
          >
            <Menu className="size-5" />
          </Button>
          <div className="flex items-center gap-2.5">
            <div className="flex size-8 items-center justify-center rounded-full bg-secondary">
              <Shield className="size-4 text-foreground" />
            </div>
            <span className="text-[14px] font-semibold text-foreground">{t("admin.headerTitle")}</span>
          </div>
          <Button
            variant="ghost"
            size="sm"
            className="ms-auto gap-1.5 text-muted-foreground"
            onClick={() => setLang(lang === "ar" ? "en" : "ar")}
          >
            <Globe className="size-4" />
            {lang === "ar" ? "English" : "العربية"}
          </Button>
        </header>
        <main className="min-h-0 flex-1 overflow-y-auto bg-[var(--apple-paper-frost)] p-4 sm:p-6 lg:p-8">
          {loading && !access ? (
            <div className="flex h-full items-center justify-center">
              <div className="size-8 animate-spin rounded-full border-2 border-border border-t-[var(--apple-pricing-blue)]" />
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
      <div className="flex size-14 items-center justify-center rounded-full bg-destructive/10">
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
            setMfaData({ challengeId: data.challengeId });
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
        <Card className="w-full max-w-sm rounded-[28px] border-0 bg-card shadow-none ring-1 ring-border">
          <CardHeader className="text-center">
            <div className="mx-auto mb-3 flex justify-center">
              <BrandLogo className="h-14 p-1.5" priority />
            </div>
            <CardTitle className="text-[21px] tracking-[-0.02em]">
              {mfaStep === "code" ? t("admin.mfa.title") : t("admin.login.title")}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {mfaStep === "login" ? (
              <form onSubmit={handleSubmit} className="flex flex-col gap-4">
                <div className="flex flex-col gap-1.5">
                  <label className="text-[12px] font-medium text-muted-foreground">{t("admin.login.email")}</label>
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
                  <label className="text-[12px] font-medium text-muted-foreground">{t("admin.login.password")}</label>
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
                  className="mt-1 h-10 w-full font-medium"
                >
                  {login.isPending ? (
                    <div className="size-4 animate-spin rounded-full border-2 border-primary-foreground/30 border-t-primary-foreground" />
                  ) : (
                    t("admin.login.signIn")
                  )}
                </Button>
              </form>
            ) : (
              <form onSubmit={handleSubmit} className="flex flex-col gap-4">
                <div className="flex flex-col gap-1.5">
                  <label className="text-[12px] font-medium text-muted-foreground">{t("admin.mfa.code")}</label>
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
                  className="mt-1 h-10 w-full font-medium"
                >
                  {mfaLogin.isPending ? (
                    <div className="size-4 animate-spin rounded-full border-2 border-primary-foreground/30 border-t-primary-foreground" />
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

function isPathActive(pathname: string, href: string) {
  if (href === "/admin") return pathname === "/admin";
  return pathname === href || pathname.startsWith(href + "/");
}

function Sidebar({
  open,
  onClose,
  onLogout,
  collapsed,
  onToggleCollapse,
}: {
  open: boolean;
  onClose: () => void;
  onLogout: () => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { lang: sidebarLang, t } = useLanguage();
  const { data: priceData } = useGoldPrices();
  const { isOwner, hasPermission } = useAdminAccess();
  const { data: badges } = useAdminBadges();
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [activeIndex, setActiveIndex] = useState(0);
  const searchRef = useRef<HTMLInputElement>(null);

  /** Sidebar href → badge key (only sections the admin may read return counts). */
  const badgeCount = (href: string) => {
    switch (href) {
      case "/admin/security/access-log":
        return badges?.accessLog ?? 0;
      case "/admin/community":
        return badges?.community ?? 0;
      case "/admin/suggestions":
        return badges?.suggestions ?? 0;
      case "/admin/contact":
        return badges?.contact ?? 0;
      default:
        return 0;
    }
  };

  /** Red count pill; a compact dot when the sidebar is collapsed. */
  const renderBadge = (count: number, isCollapsed: boolean) => {
    if (count <= 0) return null;
    if (isCollapsed) {
      return (
        <span
          className="pointer-events-none absolute end-1.5 top-1.5 flex min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-semibold leading-4 text-white"
          aria-hidden="true"
        >
          {count > 9 ? "9+" : count}
        </span>
      );
    }
    return (
      <span className="ms-auto shrink-0 rounded-full bg-destructive px-1.5 py-0.5 text-[10px] font-semibold leading-4 text-white">
        {count > 99 ? "99+" : count}
      </span>
    );
  };

  const navGroups = useMemo(
    () =>
      NAV_GROUPS.map((group) => ({
        ...group,
        items: group.items.filter((item) => {
          if (item.ownerOnly && !isOwner) return false;
          if (item.permission && !hasPermission(item.permission)) return false;
          return !item.setting || (priceData?.settings?.[item.setting] ?? "1") !== "0";
        }),
      })).filter((group) => group.items.length > 0),
    [priceData, isOwner, hasPermission]
  );

  useEffect(() => {
    const id = setTimeout(() => {
      try {
        const saved = localStorage.getItem("admin_nav_expanded");
        if (saved) setExpanded(JSON.parse(saved));
      } catch {}
    }, 0);
    return () => clearTimeout(id);
  }, []);

  const toggleGroup = (labelKey: string) => {
    setExpanded((prev) => {
      const next = { ...prev, [labelKey]: !prev[labelKey] };
      try {
        localStorage.setItem("admin_nav_expanded", JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [] as Array<{ groupKey: string; item: AdminNavItem }>;
    const results: Array<{ groupKey: string; item: AdminNavItem }> = [];
    for (const group of navGroups) {
      for (const item of group.items) {
        const ar = getTranslation(item.labelKey, "ar").toLowerCase();
        const en = getTranslation(item.labelKey, "en").toLowerCase();
        if (ar.includes(q) || en.includes(q)) {
          results.push({ groupKey: group.labelKey, item });
        }
      }
    }
    return results;
  }, [query, navGroups]);

  const currentIndex = activeIndex >= 0 && activeIndex < matches.length ? activeIndex : 0;

  const goTo = (labelKey: string, href: string) => {
    setExpanded((prev) => {
      const next = { ...prev, [labelKey]: true };
      try {
        localStorage.setItem("admin_nav_expanded", JSON.stringify(next));
      } catch {}
      return next;
    });
    setQuery("");
    setActiveIndex(0);
    onClose();
    router.push(href);
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") {
      setQuery("");
      return;
    }
    if (matches.length === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((i) => (i + 1) % matches.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((i) => (i - 1 + matches.length) % matches.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      const m = matches[currentIndex] || matches[0];
      if (m) goTo(m.groupKey, m.item.href);
    }
  };

  const handleLogout = () => {
    onLogout();
    router.refresh();
  };

  const navLinkClasses = (active: boolean, isCollapsed: boolean) =>
    cn(
      "flex items-center rounded-[10px] border border-transparent text-[14px] font-medium leading-6 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
      isCollapsed ? "min-h-11 justify-center px-0 py-2.5" : "min-h-10 gap-3 px-3 py-2.5",
      active
        ? "bg-[var(--sidebar-accent)] text-foreground"
        : "text-muted-foreground hover:bg-[var(--sidebar-accent)]/70 hover:text-foreground"
    );

  const sidebarContent = (isCollapsed: boolean) => (
    <div className="flex h-full flex-col border-s border-border bg-[var(--apple-paper-frost)]">
      <div
        className={cn(
          "relative flex h-16 shrink-0 items-center border-b border-border",
          isCollapsed ? "justify-center px-2" : "justify-between px-4"
        )}
      >
        {/* Collapsed: the full logo must stay whole and centered, so nothing
            else may sit beside it in the flow (the old inline arrow squeezed
            the logo against overflow-hidden and clipped it). */}
        <div className={cn("flex items-center gap-2", !isCollapsed && "overflow-hidden")}>
          <BrandLogo
            className="h-7 p-0.5"
            alt={isCollapsed ? t("admin.brand") : ""}
          />
          {!isCollapsed && <span className="text-[15px] font-semibold text-foreground">{t("admin.brand")}</span>}
        </div>
        <div className="flex items-center gap-1">
          {!isCollapsed && (
            <Button
              variant="ghost"
              size="icon-sm"
              className="hidden sm:inline-flex"
              onClick={onToggleCollapse}
              aria-label={t("admin.sidebar.collapse")}
              title={t("admin.sidebar.collapse")}
            >
              {sidebarLang === "ar" ? <ChevronRight className="size-4" /> : <ChevronLeft className="size-4" />}
            </Button>
          )}
          <Button
            variant="ghost"
            size="icon-sm"
            className="sm:hidden"
            onClick={onClose}
            aria-label={t("admin.sidebar.close")}
          >
            <X className="size-4" />
          </Button>
        </div>
        {/* Collapsed: the arrow is hidden until the pointer (or keyboard
            focus) reaches the sidebar, where it fades in as a floating tab on
            the sidebar edge. It stays clickable even while invisible so touch
            devices can still expand. */}
        {isCollapsed && (
          <Button
            variant="ghost"
            size="icon-sm"
            className="absolute end-0 top-1/2 hidden -translate-y-1/2 border border-border bg-[var(--apple-paper-frost)] opacity-0 shadow-sm transition-opacity duration-150 focus-visible:opacity-100 group-hover:opacity-100 sm:inline-flex ltr:translate-x-1/2 rtl:-translate-x-1/2"
            onClick={onToggleCollapse}
            aria-label={t("admin.sidebar.expand")}
            title={t("admin.sidebar.expand")}
          >
            {sidebarLang === "ar" ? <ChevronLeft className="size-4" /> : <ChevronRight className="size-4" />}
          </Button>
        )}
      </div>

      {!isCollapsed && (
        <div className="border-b border-border p-3">
          <div className="relative">
            <Search className="pointer-events-none absolute start-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              ref={searchRef}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setActiveIndex(0);
              }}
              onKeyDown={handleSearchKeyDown}
              placeholder={t("admin.search.placeholder")}
              aria-label={t("admin.search.placeholder")}
              className="h-9 ps-8 pe-8 text-sm"
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  searchRef.current?.focus();
                }}
                aria-label={t("admin.search.clear")}
                className="absolute end-2 top-1/2 -translate-y-1/2 rounded-full p-0.5 text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <X className="size-3.5" />
              </button>
            )}
          </div>
        </div>
      )}

      <nav className="min-h-0 flex-1 overflow-y-auto p-3" aria-label={t("admin.brand")}>
        {query.trim() ? (
          matches.length === 0 ? (
            <p className="px-3 py-4 text-center text-xs text-muted-foreground">{t("admin.search.empty")}</p>
          ) : (
            <div className="space-y-1.5">
              {matches.map((m, index) => {
                const Icon = m.item.icon;
                const active = isPathActive(pathname, m.item.href);
                return (
                  <Link
                    key={m.item.href}
                    href={m.item.href}
                    onClick={() => goTo(m.groupKey, m.item.href)}
                    onMouseEnter={() => setActiveIndex(index)}
                    className={cn(navLinkClasses(active, false), index === currentIndex && !active && "bg-muted text-foreground")}
                  >
                    <Icon className="size-[18px] shrink-0" />
                    <span className="truncate">{t(m.item.labelKey)}</span>
                    {renderBadge(badgeCount(m.item.href), false)}
                  </Link>
                );
              })}
            </div>
          )
        ) : isCollapsed ? (
          <div className="space-y-1.5">
            {navGroups.map((group, gi) => (
              <div key={group.labelKey} className={cn("space-y-1.5", gi > 0 && "border-t border-border pt-2")}>
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = isPathActive(pathname, item.href);
                  const label = t(item.labelKey);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={onClose}
                      title={label}
                      aria-label={label}
                      className={cn(navLinkClasses(active, true), "relative")}
                    >
                      <Icon className="size-[18px] shrink-0" />
                      <span className="sr-only">{label}</span>
                      {renderBadge(badgeCount(item.href), true)}
                    </Link>
                  );
                })}
              </div>
            ))}
          </div>
        ) : (
          <div className="space-y-1">
            {navGroups.map((group) => {
              const groupActive = group.items.some((item) => isPathActive(pathname, item.href));
              const groupOpen = expanded[group.labelKey] ?? groupActive;
              return (
                <div key={group.labelKey} className="pt-2">
                  <button
                    type="button"
                    onClick={() => toggleGroup(group.labelKey)}
                    aria-expanded={groupOpen}
                    className={cn(
                      "flex w-full items-center justify-between gap-2 rounded-[10px] px-3 py-2 text-[11px] font-semibold tracking-[0.06em] uppercase transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      groupActive ? "text-foreground" : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    <span className="truncate">{t(group.labelKey)}</span>
                    <ChevronDown
                      className={cn(
                        "size-3.5 shrink-0 transition-transform",
                        !groupOpen && (sidebarLang === "ar" ? "rotate-90" : "-rotate-90")
                      )}
                    />
                  </button>
                  {groupOpen && (
                    <div className="mt-1 space-y-1">
                      {group.items.map((item) => {
                        const Icon = item.icon;
                        const active = isPathActive(pathname, item.href);
                        return (
                          <Link
                            key={item.href}
                            href={item.href}
                            onClick={onClose}
                            aria-current={active ? "page" : undefined}
                            className={navLinkClasses(active, false)}
                          >
                            <Icon className="size-[18px] shrink-0" />
                            <span className="truncate">{t(item.labelKey)}</span>
                            {renderBadge(badgeCount(item.href), false)}
                          </Link>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </nav>

      <div className="shrink-0 border-t border-border p-3">
        <button
          onClick={handleLogout}
          title={isCollapsed ? t("admin.logout") : undefined}
          aria-label={isCollapsed ? t("admin.logout") : undefined}
          className={cn(
            "flex min-h-10 w-full items-center rounded-[10px] text-[14px] font-medium text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-destructive/60",
            isCollapsed ? "justify-center px-0 py-2.5" : "gap-3 px-3 py-2.5"
          )}
        >
          <LogOut className="size-[18px] shrink-0" />
          {!isCollapsed && <span>{t("admin.logout")}</span>}
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop sidebar (the `group` anchors the collapsed hover-reveal
          expand control in the header) */}
      <aside
        className={cn(
          "group hidden shrink-0 border-s border-border transition-[width] duration-200 sm:block",
          collapsed ? "w-16" : "w-64"
        )}
      >
        {sidebarContent(collapsed)}
      </aside>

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
              className="fixed inset-y-0 end-0 z-50 w-64 max-w-[85vw] sm:hidden"
            >
              {sidebarContent(false)}
            </motion.aside>
          </>
        )}
      </AnimatePresence>
    </>
  );
}
