"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { KeyRound, Loader2, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useLanguage } from "@/contexts/language-context";

/**
 * Public landing page for a one-time staff password-reset link.
 *
 * The token in the query string is the only credential. It is sent directly to
 * the server, consumed exactly once, and never written to localStorage. The page
 * lives outside /admin so it does not require a signed-in session.
 */
function ResetPasswordForm() {
  const { t } = useLanguage();
  const searchParams = useSearchParams();
  const token = searchParams.get("token") ?? "";

  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");

    if (password !== confirm) {
      setError(t("admin.reset.mismatch"));
      return;
    }
    if (password.length < 8 || !/[a-zA-Z\u0640-\u06FF]/.test(password) || !/\d/.test(password)) {
      setError(t("admin.reset.weak"));
      return;
    }

    setLoading(true);
    try {
      const response = await fetch("/api/admin/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, newPassword: password }),
      });
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        setError(data.error || t("admin.reset.failed"));
        return;
      }
      setDone(true);
      setPassword("");
      setConfirm("");
    } catch {
      setError(t("admin.reset.failed"));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto flex min-h-[70vh] max-w-md items-center px-4 py-12">
      <Card className="w-full border-border">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm">
            <ShieldCheck className="size-4 text-[var(--apple-blue)]" />
            {t("admin.reset.title")}
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {!token ? (
            <p className="text-sm text-muted-foreground">{t("admin.reset.missing")}</p>
          ) : done ? (
            <div className="space-y-4">
              <p className="text-sm text-emerald-600 dark:text-emerald-400">
                {t("admin.reset.success")}
              </p>
              <Button render={<Link href="/admin" />} className="w-full">
                {t("admin.reset.goToLogin")}
              </Button>
            </div>
          ) : (
            <form onSubmit={submit} className="flex flex-col gap-4">
              <p className="text-sm text-muted-foreground">{t("admin.reset.hint")}</p>

              <div className="space-y-1.5">
                <label className="text-sm font-medium text-foreground">
                  {t("admin.reset.newPassword")}
                </label>
                <Input
                  type="password"
                  dir="ltr"
                  autoComplete="new-password"
                  minLength={8}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  required
                  className="h-10"
                  placeholder="••••••••"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-sm font-medium text-foreground">
                  {t("admin.reset.confirmPassword")}
                </label>
                <Input
                  type="password"
                  dir="ltr"
                  autoComplete="new-password"
                  minLength={8}
                  value={confirm}
                  onChange={(event) => setConfirm(event.target.value)}
                  required
                  className="h-10"
                  placeholder="••••••••"
                />
              </div>

              {error && (
                <p className="text-sm text-destructive" role="alert">
                  {error}
                </p>
              )}

              <Button type="submit" disabled={loading || !password || !confirm} className="w-full gap-1.5">
                {loading ? <Loader2 className="size-4 animate-spin" /> : <KeyRound className="size-4" />}
                {t("admin.reset.submit")}
              </Button>
            </form>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[70vh] items-center justify-center">
          <Loader2 className="size-6 animate-spin text-muted-foreground" />
        </div>
      }
    >
      <ResetPasswordForm />
    </Suspense>
  );
}
