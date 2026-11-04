"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import { ScrollText, Shield, ShieldAlert, RefreshCw } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useAdminSecurityLog } from "@/hooks/use-admin-insights";
import { useLanguage } from "@/contexts/language-context";
import { cn } from "@/lib/utils";

const FILTERS = [
  { value: "admin_login", label: { ar: "تسجيل الدخول", en: "Sign-in attempts" } },
  {
    value: "admin_password_approved",
    label: { ar: "موافقات كلمات المرور", en: "Password approvals" },
  },
  {
    value: "admin_password_rejected",
    label: { ar: "رفض كلمات المرور", en: "Password rejections" },
  },
  { value: "", label: { ar: "كل الأحداث", en: "All events" } },
] as const;

const REASON_LABELS: Record<string, { ar: string; en: string }> = {
  ok: { ar: "نجاح", en: "Success" },
  invalid_credentials: { ar: "بيانات خاطئة", en: "Invalid credentials" },
  turnstile: { ar: "فشل التحقق", en: "Verification failed" },
  rate_limited: { ar: "محاولات كثيرة", en: "Rate limited" },
  admin_password_approved: { ar: "تمت الموافقة على تغيير كلمة المرور", en: "Password change approved" },
  admin_password_rejected: { ar: "تم رفض تغيير كلمة المرور", en: "Password change rejected" },
};

/** Turns `approved request_13` into just the stable prefix for display. */
function humanReason(reason: string): string {
  return reason.replace(/\s+request_\d+$/, "");
}

export default function AdminAccessLogPage() {
  const { lang } = useLanguage();
  const [filter, setFilter] = useState<string>("admin_login");
  const { data, isLoading, isFetching, refetch, isError } = useAdminSecurityLog(
    200,
    filter || undefined
  );

  const entries = data?.entries ?? [];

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
                ? "محاولات تسجيل الدخول وتفاصيل الجلسة من الجهاز فعليًا"
                : "Sign-in attempts and real client details"}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {FILTERS.map((f) => (
            <Button
              key={f.value || "all"}
              size="sm"
              variant={filter === f.value ? "default" : "outline"}
              className={cn(
                "h-8 text-xs",
                filter === f.value && "bg-[var(--apple-pricing-blue)] text-white hover:bg-[color-mix(in_srgb,var(--apple-pricing-blue)_88%,black)]"
              )}
              onClick={() => setFilter(f.value)}
            >
              {lang === "ar" ? f.label.ar : f.label.en}
            </Button>
          ))}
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
              {lang === "ar"
                ? "لا توجد أحداث مسجلة بعد. ستظهر هنا كل محاولة تسجيل دخول."
                : "No events recorded yet. Sign-in attempts will appear here."}
            </p>
          </CardContent>
        </Card>
      ) : (
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="overflow-hidden rounded-xl border border-border"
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
                      {entry.device}
                      {entry.browser ? ` · ${entry.browser}` : ""}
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
        <p className="text-xs text-muted-foreground">
          {lang === "ar"
            ? `${entries.length} حدث معروض. لا تُخزَّن كلمات المرور أو الرموز في هذا السجل.`
            : `${entries.length} entries shown. No passwords or tokens are stored in this log.`}
        </p>
      )}
    </div>
  );
}