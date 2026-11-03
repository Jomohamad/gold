"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Lock, Eye, EyeOff, KeyRound, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useLanguage } from "@/contexts/language-context";
import { useAdminAccess } from "@/app/admin/access-context";
import api from "@/lib/api";
import { clearAdminSession } from "@/lib/admin-client-session";
import toast from "react-hot-toast";

function validateStrength(password: string): boolean {
  const letters = /[a-zA-Z\u0640-\u06FF]/.test(password);
  const digits = /\d/.test(password);
  return password.length >= 8 && letters && digits;
}

export default function AdminChangePasswordPage() {
  const { t } = useLanguage();
  const { isOwner } = useAdminAccess();
  const router = useRouter();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleChangePassword = async () => {
    if (newPassword !== confirmPassword) {
      toast.error(t("admin.security.mismatch"));
      return;
    }
    if (!validateStrength(newPassword)) {
      toast.error(t("admin.security.weak"));
      return;
    }
    if (newPassword === currentPassword) {
      toast.error(t("admin.security.same"));
      return;
    }

    setLoading(true);
    try {
      const { data } = await api.post("/admin/change-password", { currentPassword, newPassword });

      if (data?.pending) {
        // Delegated (moderator) change: the owner must approve it before it
        // takes effect, so the current session stays valid and we keep the
        // admin signed in.
        toast.success(data.message || t("admin.security.requested"));
        setCurrentPassword("");
        setNewPassword("");
        setConfirmPassword("");
        return;
      }

      toast.success(t("admin.security.changed"));
      await clearAdminSession();
      // The token and cookie are now invalid, so return to the sign-in form via
      // the admin route (the panel renders the login form when unauthenticated).
      setTimeout(() => router.push("/admin"), 800);
    } catch (error: unknown) {
      const msg =
        (error as { response?: { data?: { error?: string } } })?.response?.data?.error ||
        t("admin.security.failed");
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-md">
      <Card className="border-border bg-card backdrop-blur-sm">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm">
            <Lock className="size-4 text-[var(--apple-blue)]" />
            {t("admin.security.title")}
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3">
            <ShieldCheck className="mt-0.5 size-4 shrink-0 text-amber-500" />
            <p className="text-xs leading-relaxed text-amber-700 dark:text-amber-400">
              {t("admin.security.reauthHint")}
            </p>
          </div>

          {!isOwner && (
            <div className="flex items-start gap-2 rounded-lg border border-sky-500/30 bg-sky-500/10 p-3">
              <KeyRound className="mt-0.5 size-4 shrink-0 text-sky-500" />
              <p className="text-xs leading-relaxed text-sky-700 dark:text-sky-400">
                {t("admin.security.approvalHint")}
              </p>
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium text-muted-foreground">{t("admin.security.current")}</label>
            <div className="relative">
              <Input
                type={showCurrent ? "text" : "password"}
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="h-9 pe-9"
                placeholder="••••••••"
              />
              <button
                type="button"
                onClick={() => setShowCurrent(!showCurrent)}
                className="absolute end-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                {showCurrent ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              </button>
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium text-muted-foreground">{t("admin.security.new")}</label>
            <div className="relative">
              <Input
                type={showNew ? "text" : "password"}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="h-9 pe-9"
                placeholder="••••••••"
              />
              <button
                type="button"
                onClick={() => setShowNew(!showNew)}
                className="absolute end-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                {showNew ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              </button>
            </div>
            <p className="text-[11px] text-muted-foreground/70">{t("admin.security.strength")}</p>
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium text-muted-foreground">{t("admin.security.confirm")}</label>
            <Input
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="h-9"
              placeholder="••••••••"
            />
          </div>

          <div className="pt-2">
            <Button
              onClick={handleChangePassword}
              disabled={loading || !currentPassword || !newPassword || !confirmPassword}
              className="w-full gap-1.5 bg-[var(--apple-pricing-blue)] text-white hover:bg-[color-mix(in_srgb,var(--apple-pricing-blue)_88%,black)] font-medium"
            >
              {loading ? <Loader2 className="size-4 animate-spin" /> : <KeyRound className="size-4" />}
              {t("admin.security.change")}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}