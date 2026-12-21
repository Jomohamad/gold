"use client";

import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import {
  ScrollText,
  Shield,
  ShieldAlert,
  RefreshCw,
  Search,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useAdminSecurityLog, useAdminBadges, useMarkBadgesReviewed } from "@/hooks/use-admin-insights";
import { useLanguage } from "@/contexts/language-context";
import { cn } from "@/lib/utils";

type Tab = "success" | "failed" | "all";

const TABS: Array<{ value: Tab; label: { ar: string; en: string } }> = [
  { value: "success", label: { ar: "تسجيلات ناجحة", en: "Successful logins" } },
  { value: "failed", label: { ar: "محاولات فاشلة", en: "Failed attempts" } },
  { value: "all", label: { ar: "كل الأحداث", en: "All activity" } },
];

const ROLE_OPTIONS = [
  { value: "", label: { ar: "كل الأدوار", en: "All roles" } },
  { value: "owner", label: { ar: "المالك", en: "Owner" } },
  { value: "admin", label: { ar: "مدير", en: "Admin" } },
  { value: "moderator", label: { ar: "مشرف", en: "Moderator" } },
];

const REASON_LABELS: Record<string, { ar: string; en: string }> = {
  ok: { ar: "نجاح", en: "Success" },
  invalid_credentials: { ar: "بيانات خاطئة", en: "Invalid credentials" },
  turnstile: { ar: "فشل التحقق", en: "Verification failed" },
  rate_limited: { ar: "محاولات كثيرة", en: "Rate limited" },
  mfa_pending: { ar: "بانتظار التحقق الثنائي", en: "MFA step pending" },
  mfa_invalid: { ar: "رمز التحقق الثنائي خاطئ", en: "Invalid MFA code" },
  admin_password_approved: {
    ar: "تمت الموافقة على تغيير كلمة المرور",
    en: "Password change approved",
  },
  admin_password_rejected: {
    ar: "تم رفض تغيير كلمة المرور",
    en: "Password change rejected",
  },
};

/** Turns `approved request_13` into just the stable prefix for display. */
function humanReason(reason: string): string {
  return reason.replace(/\s+request_\d+$/, "");
}

/** Local date input → `YYYY-MM-DD HH:MM:SS` in UTC (the format SQLite stores). */
function utcStamp(d: Date): string {
  return d.toISOString().slice(0, 19).replace("T", " ");
}

export default function AdminAccessLogPage() {
  const { lang } = useLanguage();
  // The sidebar badge counts sign-ins since this admin's last explicit review;
  // it only clears through the button below (never on page load or fetch).
  const { data: badges } = useAdminBadges();
  const markReviewed = useMarkBadgesReviewed();
  const unreviewed = badges?.accessLog ?? 0;

  const [tab, setTab] = useState<Tab>("success");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [role, setRole] = useState("");
  const [page, setPage] = useState(1);

  // Debounce the search box so typing does not fire a query per keystroke.
  useEffect(() => {
    const handle = setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(handle);
  }, [search]);

  const filters = useMemo(
    () => ({
      tab,
      ...(debouncedSearch ? { q: debouncedSearch } : {}),
      // Date inputs are interpreted in the admin's own timezone and converted
      // to UTC here, so the range matches the local timestamps displayed below.
      ...(fromDate ? { from: utcStamp(new Date(`${fromDate}T00:00:00`)) } : {}),
      ...(toDate ? { to: utcStamp(new Date(`${toDate}T23:59:59.999`)) } : {}),
      ...(role ? { role } : {}),
      page,
      limit: 50,
    }),
    [tab, debouncedSearch, fromDate, toDate, role, page]
  );

  const { data, isLoading, isFetching, refetch, isError } = useAdminSecurityLog(filters);

  const entries = data?.entries ?? [];
  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / (data?.limit ?? 50)));
  const hasFilters = Boolean(debouncedSearch || fromDate || toDate || role);

  const resetFilters = () => {
    setSearch("");
    setDebouncedSearch("");
    setFromDate("");
    setToDate("");
    setRole("");
    setPage(1);
  };

  const tabCount = (value: Tab) =>
    value === "success"
      ? data?.successCount ?? 0
      : value === "failed"
        ? data?.failedCount ?? 0
        : data?.allCount ?? 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-full bg-secondary">
            <ScrollText className="size-5 text-[var(--apple-blue)]" />
          </div>
          <div>
            <h1 className="text-[28px] leading-[1.1] font-semibold tracking-[-0.02em] text-foreground">
              {lang === "ar" ? "سجل الوصول" : "Access log"}
            </h1>
            <p className="text-sm text-muted-foreground">
              {lang === "ar"
                ? "تسجيلات الدخول الناجحة والمحاولات الفاشلة مع الجهاز وعنوان IP"
                : "Successful sign-ins and failed attempts with device and IP details"}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {unreviewed > 0 && (
            <Button
              size="sm"
              variant="outline"
              className="h-8 text-xs"
              disabled={markReviewed.isPending}
              onClick={() => markReviewed.mutate("accessLog")}
            >
              {lang === "ar"
                ? `تعليم ${unreviewed} كمراجَع`
                : `Mark ${unreviewed} as reviewed`}
            </Button>
          )}
          <Button
            size="sm"
            variant="ghost"
            className="size-8"
            onClick={() => void refetch()}
            disabled={isFetching}
            aria-label="refresh"
          >
            <RefreshCw className={cn("size-4", isFetching && "animate-spin")} />
          </Button>
        </div>
      </div>

      {/* The two sign-in tabs plus the full log (the full log keeps the other
          audited events, like password approvals, reachable). */}
      <div className="flex flex-wrap gap-2">
        {TABS.map((t) => (
          <Button
            key={t.value}
            size="sm"
            variant={tab === t.value ? "default" : "outline"}
            className={cn(
              "h-8 text-xs",
              tab === t.value &&
                "bg-[var(--apple-pricing-blue)] text-white hover:bg-[color-mix(in_srgb,var(--apple-pricing-blue)_88%,black)]"
            )}
            onClick={() => {
              setTab(t.value);
              setPage(1);
            }}
          >
            {lang === "ar" ? t.label.ar : t.label.en}
            <span
              className={cn(
                "ms-1.5 rounded-full px-1.5 py-0.5 text-[10px] font-semibold",
                tab === t.value
                  ? "bg-white/20 text-white"
                  : t.value === "failed"
                    ? "bg-destructive/10 text-destructive"
                    : "bg-muted text-muted-foreground"
              )}
            >
              {tabCount(t.value)}
            </span>
          </Button>
        ))}
      </div>

      {/* Shared filters: search, local date range and role. */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-56">
          <Search className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={lang === "ar" ? "بحث بالبريد أو IP..." : "Search email or IP..."}
            className="h-9 w-full rounded-lg border border-input bg-transparent ps-8 pe-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
          />
        </div>
        <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
          {lang === "ar" ? "من" : "From"}
          <input
            type="date"
            value={fromDate}
            onChange={(e) => {
              setFromDate(e.target.value);
              setPage(1);
            }}
            className="h-9 rounded-lg border border-input bg-transparent px-2 text-xs text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
          />
        </label>
        <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
          {lang === "ar" ? "إلى" : "To"}
          <input
            type="date"
            value={toDate}
            onChange={(e) => {
              setToDate(e.target.value);
              setPage(1);
            }}
            className="h-9 rounded-lg border border-input bg-transparent px-2 text-xs text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
          />
        </label>
        <select
          value={role}
          onChange={(e) => {
            setRole(e.target.value);
            setPage(1);
          }}
          className="h-9 rounded-lg border border-input bg-transparent px-2 text-xs text-foreground outline-none dark:bg-input/30"
        >
          {ROLE_OPTIONS.map((r) => (
            <option key={r.value} value={r.value}>
              {lang === "ar" ? r.label.ar : r.label.en}
            </option>
          ))}
        </select>
        {hasFilters && (
          <Button size="sm" variant="ghost" className="h-9 text-xs" onClick={resetFilters}>
            {lang === "ar" ? "إعادة ضبط" : "Reset"}
          </Button>
        )}
      </div>

      {isError ? (
        <Card className="bg-card border-destructive/40">
          <CardContent className="py-8 text-center text-sm text-destructive">
            {lang === "ar" ? "تعذر تحميل السجل." : "Failed to load the access log."}
          </CardContent>
        </Card>
      ) : isLoading ? (
        <div className="flex min-h-[40vh] items-center justify-center">
          <div className="size-8 animate-spin rounded-full border-2 border-border border-t-[var(--apple-pricing-blue)]" />
        </div>
      ) : entries.length === 0 ? (
        <Card className="bg-card border-border">
          <CardContent className="py-12 text-center">
            <Shield className="mx-auto mb-3 size-8 text-muted-foreground/50" />
            <p className="text-sm text-muted-foreground">
              {tab === "failed"
                ? lang === "ar"
                  ? "لا توجد محاولات دخول فاشلة."
                  : "No failed sign-in attempts."
                : tab === "success"
                  ? lang === "ar"
                    ? "لا توجد تسجيلات دخول ناجحة بعد."
                    : "No successful sign-ins yet."
                  : lang === "ar"
                    ? "لا توجد أحداث مسجلة بعد."
                    : "No events recorded yet."}
            </p>
          </CardContent>
        </Card>
      ) : (
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="overflow-x-auto rounded-xl border border-border"
        >
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/40">
                <th className="px-3 py-2.5 text-start text-xs font-medium text-muted-foreground">
                  {lang === "ar" ? "النتيجة" : "Result"}
                </th>
                <th className="px-3 py-2.5 text-start text-xs font-medium text-muted-foreground">
                  {lang === "ar" ? "البريد" : "Email"}
                </th>
                <th className="px-3 py-2.5 text-start text-xs font-medium text-muted-foreground">
                  {lang === "ar" ? "الحساب المتأثر" : "Affected account"}
                </th>
                <th className="px-3 py-2.5 text-start text-xs font-medium text-muted-foreground">
                  {lang === "ar" ? "الدور" : "Role"}
                </th>
                <th className="px-3 py-2.5 text-start text-xs font-medium text-muted-foreground">IP</th>
                <th className="px-3 py-2.5 text-start text-xs font-medium text-muted-foreground">
                  {lang === "ar" ? "الجهاز" : "Device"}
                </th>
                <th className="px-3 py-2.5 text-start text-xs font-medium text-muted-foreground">
                  {lang === "ar" ? "النظام" : "OS"}
                </th>
                <th className="px-3 py-2.5 text-start text-xs font-medium text-muted-foreground">
                  {lang === "ar" ? "الوقت" : "Time"}
                </th>
              </tr>
            </thead>
            <tbody>
              {entries.map((entry) => {
                const ok = entry.success === 1;
                const reason = REASON_LABELS[entry.reason];
                return (
                  <tr key={entry.id} className="border-b border-border transition-colors hover:bg-secondary">
                    <td className="px-3 py-2.5">
                      <span
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium",
                          ok ? "bg-emerald-500/10 text-emerald-500" : "bg-destructive/10 text-destructive"
                        )}
                      >
                        {ok ? <Shield className="size-3" /> : <ShieldAlert className="size-3" />}
                        {reason
                          ? lang === "ar"
                            ? reason.ar
                            : reason.en
                          : entry.reason
                            ? humanReason(entry.reason)
                            : "—"}
                      </span>
                    </td>
                    <td className="max-w-[180px] truncate px-3 py-2.5 text-xs">{entry.actor || "—"}</td>
                    <td className="max-w-[180px] truncate px-3 py-2.5 text-xs text-muted-foreground">
                      {entry.target || "—"}
                    </td>
                    <td className="px-3 py-2.5 text-xs">{entry.role || "—"}</td>
                    <td className="px-3 py-2.5 font-mono text-xs">{entry.ip_address || "—"}</td>
                    <td className="px-3 py-2.5 text-xs">
                      <span className="inline-flex flex-wrap items-center gap-1.5">
                        {entry.device}
                        {entry.browser ? ` · ${entry.browser}` : ""}
                        {entry.new_device === true && (
                          <span
                            title={
                              lang === "ar"
                                ? "أول تسجيل دخول ناجح من هذا المتصفح لهذا الحساب"
                                : "First successful sign-in from this browser for this account"
                            }
                            className="rounded-full bg-destructive/10 px-1.5 py-0.5 text-[10px] font-semibold text-destructive"
                          >
                            {lang === "ar" ? "جهاز جديد" : "New device"}
                          </span>
                        )}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-xs">{entry.os}</td>
                    <td className="whitespace-nowrap px-3 py-2.5 font-mono text-xs text-muted-foreground">
                      {new Date(entry.created_at.replace(" ", "T") + "Z").toLocaleString(
                        lang === "ar" ? "ar-EG" : "en-GB"
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </motion.div>
      )}

      {entries.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-muted-foreground">
            {lang === "ar"
              ? `${total} حدث. لا تُخزَّن كلمات المرور أو الرموز في هذا السجل.`
              : `${total} events. No passwords or tokens are stored in this log.`}
          </p>
          {totalPages > 1 && (
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                className="h-8 text-xs"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                <ChevronLeft className="size-3.5" />
                {lang === "ar" ? "السابق" : "Prev"}
              </Button>
              <span className="text-xs text-muted-foreground">
                {page} / {totalPages}
              </span>
              <Button
                size="sm"
                variant="outline"
                className="h-8 text-xs"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                {lang === "ar" ? "التالي" : "Next"}
                <ChevronRight className="size-3.5" />
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
