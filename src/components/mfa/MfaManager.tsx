"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, ShieldCheck, ShieldOff, KeyRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useLanguage } from "@/contexts/language-context";
import api from "@/lib/api";
import toast from "react-hot-toast";

interface MfaStatus {
  enrolled: boolean;
  pending: boolean;
  required: boolean;
}

interface MfaSetup {
  secret: string;
  otpauthUri: string;
  recoveryCodes: string[];
}

function errorText(error: unknown, fallback: string): string {
  return (error as { response?: { data?: { error?: string } } })?.response?.data?.error || fallback;
}

/**
 * Optional/required two-factor management for the signed-in account.
 *
 * `variant` selects the API surface: "admin" for owner/moderator accounts and
 * "account" for public members. The endpoints are the only difference — all
 * enforcement is server-side.
 */
export function MfaManager({ variant }: { variant: "admin" | "account" }) {
  const { t } = useLanguage();
  const queryClient = useQueryClient();

  const statusQuery = useQuery({
    queryKey: ["mfa", "status", variant],
    queryFn: async (): Promise<MfaStatus> => {
      const url = variant === "admin" ? "/admin/mfa" : "/auth/mfa";
      const { data } = await api.get(url);
      return data.status as MfaStatus;
    },
  });

  const [currentPassword, setCurrentPassword] = useState("");
  const [code, setCode] = useState("");
  const [setup, setSetup] = useState<MfaSetup | null>(null);

  const enrolled = statusQuery.data?.enrolled ?? false;
  const required = statusQuery.data?.required ?? false;

  const resetForm = () => {
    setCurrentPassword("");
    setCode("");
    setSetup(null);
  };

  const startEnroll = useMutation({
    mutationFn: async (): Promise<MfaSetup> => {
      const { data } =
        variant === "admin"
          ? await api.post("/admin/mfa/enroll", { currentPassword })
          : await api.post("/auth/mfa", { currentPassword });
      return {
        secret: data.secret,
        otpauthUri: data.otpauthUri,
        recoveryCodes: data.recoveryCodes ?? [],
      };
    },
    onSuccess: (data) => {
      setSetup(data);
      setCode("");
    },
    onError: (error) => toast.error(errorText(error, t("admin.mfa.error"))),
  });

  const confirmEnroll = useMutation({
    mutationFn: async () => {
      if (variant === "admin") {
        await api.post("/admin/mfa/confirm", { code });
      } else {
        await api.patch("/auth/mfa", { action: "confirm", code });
      }
    },
    onSuccess: () => {
      toast.success(t("admin.mfa.confirmed"));
      resetForm();
      void queryClient.invalidateQueries({ queryKey: ["mfa", "status", variant] });
    },
    onError: (error) => toast.error(errorText(error, t("admin.mfa.error"))),
  });

  const disable = useMutation({
    mutationFn: async () => {
      if (variant === "admin") {
        await api.post("/admin/mfa/disable", { currentPassword, code });
      } else {
        await api.patch("/auth/mfa", { action: "disable", currentPassword, code });
      }
    },
    onSuccess: () => {
      toast.success(t("admin.mfa.disabled"));
      resetForm();
      void queryClient.invalidateQueries({ queryKey: ["mfa", "status", variant] });
    },
    onError: (error) => toast.error(errorText(error, t("admin.mfa.error"))),
  });

  const busy = startEnroll.isPending || confirmEnroll.isPending || disable.isPending;

  if (statusQuery.isLoading) {
    return (
      <div className="flex items-center justify-center py-8">
        <Loader2 className="size-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <Card className="border-border bg-card backdrop-blur-sm">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-sm">
          {enrolled ? (
            <ShieldCheck className="size-4 text-emerald-500" />
          ) : (
            <ShieldOff className="size-4 text-muted-foreground" />
          )}
          {variant === "account" ? t("account.mfa.title") : t("admin.mfa.title")}
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <p className="text-xs text-muted-foreground">
          {enrolled ? t("admin.mfa.status.on") : t("admin.mfa.status.off")}
        </p>
        {required && variant === "admin" && (
          <p className="text-xs text-amber-600 dark:text-amber-400">{t("admin.mfa.ownerMandatory")}</p>
        )}

        {!enrolled && !setup && (
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-muted-foreground">
                {t("admin.security.current")}
              </label>
              <Input
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="h-9"
                placeholder="••••••••"
              />
            </div>
            <Button
              onClick={() => startEnroll.mutate()}
              disabled={busy || !currentPassword}
              className="w-full gap-1.5 bg-[var(--apple-pricing-blue)] text-white hover:bg-[color-mix(in_srgb,var(--apple-pricing-blue)_88%,black)] font-medium"
            >
              {startEnroll.isPending ? <Loader2 className="size-4 animate-spin" /> : <KeyRound className="size-4" />}
              {t("admin.mfa.enable")}
            </Button>
          </div>
        )}

        {!enrolled && setup && (
          <div className="flex flex-col gap-3">
            <p className="text-xs text-muted-foreground">{t("admin.mfa.enrollHint")}</p>
            <div className="flex flex-col gap-1">
              <span className="text-xs font-medium text-muted-foreground">{t("admin.mfa.secretLabel")}</span>
              <code className="break-all rounded bg-muted/60 p-2 font-mono text-[0.7rem] text-foreground">
                {setup.secret}
              </code>
            </div>
            <div className="flex flex-col gap-1">
              <span className="text-xs font-medium text-muted-foreground">{t("admin.mfa.manualSetup")}</span>
              <code className="break-all rounded bg-muted/60 p-2 font-mono text-[0.7rem] text-muted-foreground">
                {setup.otpauthUri}
              </code>
            </div>
            {setup.recoveryCodes.length > 0 && (
              <div className="flex flex-col gap-1">
                <span className="text-xs font-medium text-foreground">{t("admin.mfa.recoveryLabel")}</span>
                <div className="grid grid-cols-2 gap-1 font-mono text-[0.7rem] text-foreground">
                  {setup.recoveryCodes.map((rc) => (
                    <span key={rc} className="rounded bg-muted/60 p-1">
                      {rc.slice(0, 4)}-{rc.slice(4, 8)}-{rc.slice(8)}
                    </span>
                  ))}
                </div>
              </div>
            )}
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-muted-foreground">{t("admin.mfa.code")}</label>
              <Input
                inputMode="numeric"
                autoComplete="one-time-code"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                className="h-9"
                placeholder="123456"
              />
            </div>
            <div className="flex gap-2">
              <Button
                onClick={() => confirmEnroll.mutate()}
                disabled={busy || !code}
                className="flex-1 gap-1.5 bg-[var(--apple-pricing-blue)] text-white hover:bg-[color-mix(in_srgb,var(--apple-pricing-blue)_88%,black)] font-medium"
              >
                {confirmEnroll.isPending ? <Loader2 className="size-4 animate-spin" /> : <ShieldCheck className="size-4" />}
                {t("admin.mfa.verify")}
              </Button>
              <Button variant="ghost" onClick={resetForm} disabled={busy}>
                {t("admin.mfa.back")}
              </Button>
            </div>
          </div>
        )}

        {enrolled && !required && (
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-muted-foreground">
                {t("admin.security.current")}
              </label>
              <Input
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="h-9"
                placeholder="••••••••"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-muted-foreground">{t("admin.mfa.code")}</label>
              <Input
                inputMode="numeric"
                autoComplete="one-time-code"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                className="h-9"
                placeholder="123456"
              />
            </div>
            <Button
              variant="destructive"
              onClick={() => disable.mutate()}
              disabled={busy || !currentPassword || !code}
              className="w-full gap-1.5"
            >
              {disable.isPending ? <Loader2 className="size-4 animate-spin" /> : <ShieldOff className="size-4" />}
              {t("admin.mfa.disable")}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
