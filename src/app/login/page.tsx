"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2, LogIn, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { BrandLogo } from "@/components/layout/BrandLogo";
import { useLanguage } from "@/contexts/language-context";
import { TurnstileWidget } from "@/components/turnstile/TurnstileWidget";
import { useUserLogin, useUserMfaLogin, errorMessage } from "@/hooks/use-user";

/**
 * Member sign-in.
 *
 * Accounts are optional: this page is never linked as a requirement to read the
 * site, and every price, chart and article stays public without signing in.
 * When the account has two-factor authentication enabled, a second step asks
 * for the code before the session is created.
 */
export default function LoginPage() {
  const router = useRouter();
  const { lang } = useLanguage();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [challenge, setChallenge] = useState<{ challengeId: string; email?: string } | null>(null);
  const [code, setCode] = useState("");
  const [turnstileToken, setTurnstileToken] = useState("");
  // Remounting the widget is the supported way to obtain a fresh token after
  // the previous one has been consumed by a failed attempt.
  const [captchaKey, setCaptchaKey] = useState(0);
  const turnstileConfigured = Boolean(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY);
  const login = useUserLogin();
  const mfaLogin = useUserMfaLogin();

  // Read the redirect target from the URL directly so the page stays statically
  // renderable (no `useSearchParams` suspense requirement).
  const nextPath = () => {
    if (typeof window === "undefined") return "/account";
    const target = new URLSearchParams(window.location.search).get("next");
    // Only same-site relative paths, so `?next=` cannot become an open redirect.
    return target && target.startsWith("/") && !target.startsWith("//") ? target : "/account";
  };

  const resetCaptcha = () => {
    if (!turnstileConfigured) return;
    setTurnstileToken("");
    setCaptchaKey((value) => value + 1);
  };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (login.isPending) return;
    setError("");
    login.mutate(
      { email, password, ...(turnstileToken ? { turnstileToken } : {}) },
      {
        onSuccess: (data) => {
          if (data?.mfaRequired) {
            setChallenge({ challengeId: data.challengeId, email: data.email });
            setCode("");
          } else {
            router.replace(nextPath());
          }
        },
        onError: (err) => {
          setError(
            errorMessage(err, lang === "ar" ? "تعذر تسجيل الدخول" : "Could not sign in")
          );
          // Turnstile tokens are single-use. A token that was sent to a failed
          // attempt cannot be replayed, so make sure the retry gets a new one.
          if (turnstileToken) resetCaptcha();
        },
      }
    );
  };

  const submitMfa = (event: React.FormEvent) => {
    event.preventDefault();
    if (!challenge || mfaLogin.isPending) return;
    setError("");
    mfaLogin.mutate(
      { challengeId: challenge.challengeId, code },
      {
        onSuccess: () => router.replace(nextPath()),
        onError: (err) =>
          setError(errorMessage(err, lang === "ar" ? "رمز غير صحيح" : "Invalid code")),
      }
    );
  };

  return (
    <div className="mx-auto flex min-h-[70vh] max-w-md flex-col justify-center px-4 py-16">
      <Card className="border-border bg-card backdrop-blur-sm">
        <CardContent className="p-6">
          <div className="mb-6 flex items-center gap-3">
            <BrandLogo className="h-11 p-1.5" priority />
            <div>
              <h1 className="text-[21px] leading-snug font-semibold tracking-[-0.02em] text-foreground">
                {lang === "ar" ? "تسجيل الدخول" : "Sign in"}
              </h1>
              <p className="text-xs text-muted-foreground">
                {lang === "ar"
                  ? "الحساب اختياري — يمكنك تصفح الموقع بدون تسجيل"
                  : "Optional — you can browse the whole site without an account"}
              </p>
            </div>
          </div>

          {challenge ? (
            <form onSubmit={submitMfa} className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="login-mfa" className="text-sm font-medium text-foreground">
                  {lang === "ar" ? "رمز التحقق بخطوتين" : "Two-factor code"}
                </label>
                <Input
                  id="login-mfa"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  dir="ltr"
                  autoFocus
                  required
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="123456"
                />
              </div>

              {error && (
                <p role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-400">
                  {error}
                </p>
              )}

              <Button type="submit" disabled={mfaLogin.isPending} className="w-full gap-2">
                {mfaLogin.isPending ? <Loader2 className="size-4 animate-spin" /> : <ShieldCheck className="size-4" />}
                {lang === "ar" ? "تأكيد" : "Verify"}
              </Button>

              <button
                type="button"
                onClick={() => {
                  setChallenge(null);
                  setCode("");
                  setError("");
                  // The first-step token was consumed before the MFA challenge.
                  resetCaptcha();
                }}
                className="text-center text-xs text-muted-foreground hover:text-foreground"
              >
                {lang === "ar" ? "رجوع" : "Back"}
              </button>
            </form>
          ) : (
            <form onSubmit={submit} className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="login-email" className="text-sm font-medium text-foreground">
                  {lang === "ar" ? "البريد الإلكتروني" : "Email"}
                </label>
                <Input
                  id="login-email"
                  type="email"
                  dir="ltr"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="login-password" className="text-sm font-medium text-foreground">
                  {lang === "ar" ? "كلمة المرور" : "Password"}
                </label>
                <Input
                  id="login-password"
                  type="password"
                  dir="ltr"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>

              {turnstileConfigured && (
                <TurnstileWidget
                  key={captchaKey}
                  onVerify={setTurnstileToken}
                  onExpire={() => setTurnstileToken("")}
                  language={lang}
                />
              )}

              {error && (
                <p role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-400">
                  {error}
                </p>
              )}

              <Button type="submit" disabled={login.isPending} className="w-full gap-2">
                {login.isPending ? <Loader2 className="size-4 animate-spin" /> : <LogIn className="size-4" />}
                {lang === "ar" ? "دخول" : "Sign in"}
              </Button>
            </form>
          )}

          <p className="mt-4 text-center text-sm text-muted-foreground">
            {lang === "ar" ? "ليس لديك حساب؟" : "No account yet?"}{" "}
            <Link href="/register" className="font-medium text-[var(--apple-blue)] hover:underline">
              {lang === "ar" ? "أنشئ حسابًا" : "Create one"}
            </Link>
          </p>
        </CardContent>
      </Card>
    </div>
  );
}