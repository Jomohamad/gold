"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { Card, CardContent } from "@/components/ui/card";
import { BrandLogo } from "@/components/layout/BrandLogo";
import { useLanguage } from "@/contexts/language-context";
import { TurnstileWidget } from "@/components/turnstile/TurnstileWidget";
import { GoogleSignInButton } from "@/components/auth/google-sign-in-button";
import { useRegister, errorMessage } from "@/hooks/use-user";

/**
 * Creates a real member account.
 *
 * The account is written to the database by the server and the visitor is signed
 * in immediately. Registration is never required to browse the site.
 */
export default function RegisterPage() {
  const router = useRouter();
  const { lang } = useLanguage();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [turnstileToken, setTurnstileToken] = useState("");
  // Remounting the widget is the supported way to obtain a fresh token after
  // the previous one has been consumed by a failed attempt.
  const [captchaKey, setCaptchaKey] = useState(0);
  const turnstileConfigured = Boolean(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY);
  const register = useRegister();

  const resetCaptcha = () => {
    if (!turnstileConfigured) return;
    setTurnstileToken("");
    setCaptchaKey((value) => value + 1);
  };

  // Same safe `?next=` handling as the sign-in page: relative paths only, so it
  // can never be used as an open redirect.
  const nextPath = () => {
    if (typeof window === "undefined") return "/account";
    const target = new URLSearchParams(window.location.search).get("next");
    return target && target.startsWith("/") && !target.startsWith("//") ? target : "/account";
  };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (register.isPending) return;
    setError("");
    if (password !== confirm) {
      setError(lang === "ar" ? "كلمتا المرور غير متطابقتين" : "The passwords do not match");
      return;
    }
    register.mutate(
      { name, email, password, ...(turnstileToken ? { turnstileToken } : {}) },
      {
        onSuccess: () => router.replace(nextPath()),
        onError: (err) => {
          setError(
            errorMessage(err, lang === "ar" ? "تعذر إنشاء الحساب" : "Could not create the account")
          );
          // Turnstile tokens are single-use. A token that was sent to a failed
          // attempt cannot be replayed, so make sure the retry gets a new one.
          if (turnstileToken) resetCaptcha();
        },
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
                {lang === "ar" ? "إنشاء حساب" : "Create an account"}
              </h1>
              <p className="text-xs text-muted-foreground">
                {lang === "ar"
                  ? "لمتابعة مشاركاتك وإعجابك وتعليقاتك"
                  : "To keep track of your posts, likes and comments"}
              </p>
            </div>
          </div>

          <form onSubmit={submit} className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="reg-name" className="text-sm font-medium text-foreground">
                {lang === "ar" ? "الاسم" : "Name"}
              </label>
              <Input
                id="reg-name"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={lang === "ar" ? "اسمك كما تريد ظهوره" : "Your display name"}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="reg-email" className="text-sm font-medium text-foreground">
                {lang === "ar" ? "البريد الإلكتروني" : "Email"}
              </label>
              <Input
                id="reg-email"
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
              <label htmlFor="reg-password" className="text-sm font-medium text-foreground">
                {lang === "ar" ? "كلمة المرور" : "Password"}
              </label>
              <PasswordInput
                id="reg-password"
                dir="ltr"
                autoComplete="new-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                showLabel={lang === "ar" ? "إظهار كلمة المرور" : "Show password"}
                hideLabel={lang === "ar" ? "إخفاء كلمة المرور" : "Hide password"}
              />
              <p className="text-[11px] text-muted-foreground">
                {lang === "ar"
                  ? "8 أحرف على الأقل، وتحتوي على حروف وأرقام."
                  : "At least 8 characters, including letters and numbers."}
              </p>
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="reg-confirm" className="text-sm font-medium text-foreground">
                {lang === "ar" ? "تأكيد كلمة المرور" : "Confirm password"}
              </label>
              <PasswordInput
                id="reg-confirm"
                dir="ltr"
                autoComplete="new-password"
                required
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                showLabel={lang === "ar" ? "إظهار كلمة المرور" : "Show password"}
                hideLabel={lang === "ar" ? "إخفاء كلمة المرور" : "Hide password"}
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

            <Button type="submit" disabled={register.isPending} className="w-full gap-2">
              {register.isPending ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <UserPlus className="size-4" />
              )}
              {lang === "ar" ? "إنشاء الحساب" : "Create account"}
            </Button>
          </form>

          <div className="mt-4">
            <GoogleSignInButton next={nextPath()} />
          </div>

          <p className="mt-4 text-center text-sm text-muted-foreground">
            {lang === "ar" ? "لديك حساب بالفعل؟" : "Already have an account?"}{" "}
            <Link href="/login" className="font-medium text-[var(--apple-blue)] hover:underline">
              {lang === "ar" ? "تسجيل الدخول" : "Sign in"}
            </Link>
          </p>
        </CardContent>
      </Card>
    </div>
  );
}