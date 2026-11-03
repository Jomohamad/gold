"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  CalendarDays,
  Eye,
  EyeOff,
  KeyRound,
  Lightbulb,
  Loader2,
  Lock,
  Mail,
  Database,
  Save,
  ShieldCheck,
  SlidersHorizontal,
  UserRound,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { SectionHeading } from "@/components/ui/section-heading";
import { ProfileAvatar } from "@/components/account/ProfileAvatar";
import { BrandLogo } from "@/components/layout/BrandLogo";
import { AvatarUploader } from "@/components/account/avatar-uploader";
import { PreferencesPanel } from "@/components/account/preferences-panel";
import { DataControls } from "@/components/account/data-controls";
import { MfaManager } from "@/components/mfa/MfaManager";
import { useLanguage } from "@/contexts/language-context";
import { cn } from "@/lib/utils";
import {
  useCurrentUser,
  useUpdateProfile,
  errorMessage,
  type AccountUser,
} from "@/hooks/use-user";

const ACCOUNT_STATUS_LABELS: Record<string, { ar: string; en: string; className: string }> = {
  active: { ar: "نشط", en: "Active", className: "text-emerald-400 border-emerald-500/30" },
  suspended: { ar: "موقوف", en: "Suspended", className: "text-amber-400 border-amber-500/30" },
  disabled: { ar: "معطّل", en: "Disabled", className: "text-red-400 border-red-500/30" },
  deleted: { ar: "محذوف", en: "Deleted", className: "text-red-400 border-red-500/30" },
};

function formatDate(value: string, lang: string): string {
  const d = new Date(value);
  if (isNaN(d.getTime())) return value;
  return d.toLocaleDateString(lang === "ar" ? "ar-EG" : "en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

/**
 * Edit the signed-in member's own details and security settings.
 *
 * The current password is required by the SERVER for any email or password
 * change (`PATCH /api/account/profile`); the fields here are only a convenience
 * mirror of that rule. The stored hash is never sent to or accepted from the
 * client. Changing the password also rotates the session generation, so other
 * devices are signed out while this one keeps working.
 */
export default function AccountProfilePage() {
  const { data: user, isLoading } = useCurrentUser();

  if (isLoading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <Loader2 className="size-6 animate-spin text-[var(--apple-blue)]" />
      </div>
    );
  }

  // Remount on account switch so a previous member's values can never linger.
  return user ? <ProfileEditor key={user.id} user={user} /> : <SignInPrompt />;
}

function SignInPrompt() {
  const { lang } = useLanguage();

  return (
    <div className="mx-auto flex min-h-[70vh] max-w-md flex-col items-center justify-center gap-4 px-4 text-center">
      <BrandLogo className="h-14 p-2" priority />
      <h1 className="text-[28px] leading-[1.1] font-semibold tracking-[-0.02em] text-foreground">
        {lang === "ar" ? "سجّل الدخول أولًا" : "Sign in first"}
      </h1>
      <Button render={<Link href="/login?next=/account/profile" />}>
        {lang === "ar" ? "تسجيل الدخول" : "Sign in"}
      </Button>
    </div>
  );
}

function ProfileEditor({ user }: { user: AccountUser }) {
  const { lang } = useLanguage();
  const updateProfile = useUpdateProfile();

  const [name, setName] = useState(user.name);
  const [email, setEmail] = useState(user.email);
  const [emailPassword, setEmailPassword] = useState("");
  const [detailsError, setDetailsError] = useState("");

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [securityError, setSecurityError] = useState("");

  const emailChanging = email.trim().toLowerCase() !== user.email;
  const accountStatus = ACCOUNT_STATUS_LABELS[user.status ?? "active"] ?? ACCOUNT_STATUS_LABELS.active;

  const saveDetails = (event: React.FormEvent) => {
    event.preventDefault();
    if (updateProfile.isPending) return;
    setDetailsError("");

    if (name.trim().length < 2) {
      setDetailsError(lang === "ar" ? "الاسم قصير جدًا." : "The name is too short.");
      return;
    }
    if (emailChanging && !emailPassword) {
      setDetailsError(
        lang === "ar"
          ? "أدخل كلمة المرور الحالية لتغيير البريد الإلكتروني."
          : "Enter your current password to change your email."
      );
      return;
    }

    updateProfile.mutate(
      {
        name: name.trim(),
        email: email.trim(),
        ...(emailChanging ? { current_password: emailPassword } : {}),
        successMessage: lang === "ar" ? "تم حفظ الملف" : "Profile saved",
      },
      {
        onSuccess: () => setEmailPassword(""),
        onError: (err) =>
          setDetailsError(
            errorMessage(err, lang === "ar" ? "تعذر حفظ البيانات" : "Could not save")
          ),
      }
    );
  };

  const savePassword = (event: React.FormEvent) => {
    event.preventDefault();
    if (updateProfile.isPending) return;
    setSecurityError("");

    if (!currentPassword) {
      setSecurityError(lang === "ar" ? "أدخل كلمة المرور الحالية." : "Enter your current password.");
      return;
    }
    if (newPassword.length < 8 || !/[A-Za-z]/.test(newPassword) || !/\d/.test(newPassword)) {
      setSecurityError(
        lang === "ar"
          ? "كلمة المرور يجب أن تكون 8 أحرف على الأقل وتتضمن حروفًا وأرقامًا."
          : "Password must be at least 8 characters and include letters and numbers."
      );
      return;
    }
    if (newPassword !== confirmPassword) {
      setSecurityError(
        lang === "ar" ? "كلمتا المرور الجديدتان غير متطابقتين." : "The new passwords do not match."
      );
      return;
    }

    updateProfile.mutate(
      {
        current_password: currentPassword,
        new_password: newPassword,
        successMessage: lang === "ar" ? "تم تغيير كلمة المرور" : "Password changed",
      },
      {
        onSuccess: () => {
          setCurrentPassword("");
          setNewPassword("");
          setConfirmPassword("");
        },
        onError: (err) =>
          setSecurityError(
            errorMessage(err, lang === "ar" ? "تعذر تغيير كلمة المرور" : "Could not change the password")
          ),
      }
    );
  };

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6 lg:px-8">
      <Link
        href="/account"
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-[var(--apple-blue)]"
      >
        {lang === "ar" ? "→ رجوع إلى حسابك" : "← Back to your account"}
      </Link>

      {/* Summary */}
      <Card className="surface-premium mt-4 overflow-hidden">
        <CardContent className="flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <ProfileAvatar name={user.name} src={user.avatar_url} className="size-14 text-xl" />
            <div className="min-w-0">
              <h1 className="truncate text-[21px] leading-snug font-semibold tracking-[-0.02em] text-foreground">{user.name}</h1>
              <p className="mt-0.5 flex items-center gap-1.5 text-sm text-muted-foreground" dir="ltr">
                <Lock className="size-3.5 shrink-0" />
                <span className="truncate">{user.email}</span>
              </p>
              <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                <span className="inline-flex items-center gap-1">
                  <CalendarDays className="size-3.5" />
                  {lang === "ar" ? "عضو منذ" : "Member since"} {formatDate(user.created_at, lang)}
                </span>
                <span className={cn("inline-flex items-center gap-1 rounded-full border px-2 py-0.5", accountStatus.className)}>
                  <ShieldCheck className="size-3.5" />
                  {lang === "ar" ? accountStatus.ar : accountStatus.en}
                </span>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Community shortcuts: both destinations are real, public pages. */}
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <Link
          href="/community"
          className="bg-card group flex items-center gap-3 rounded-xl border p-4 transition-colors hover:border-[var(--apple-blue)]/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
        >
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-secondary text-[var(--apple-blue)]">
            <Users className="size-5" />
          </span>
          <span className="min-w-0">
            <span className="block text-sm font-semibold text-foreground">
              {lang === "ar" ? "مجتمع ذهب" : "Dhahab community"}
            </span>
            <span className="block truncate text-xs text-muted-foreground">
              {lang === "ar" ? "شارك وتابع نقاشات الأعضاء" : "Join and follow member discussions"}
            </span>
          </span>
          <ArrowUpRight className="ms-auto size-4 shrink-0 text-muted-foreground transition-colors group-hover:text-[var(--apple-blue)]" />
        </Link>
        <Link
          href="/suggestions"
          className="bg-card group flex items-center gap-3 rounded-xl border p-4 transition-colors hover:border-[var(--apple-blue)]/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
        >
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-secondary text-[var(--apple-blue)]">
            <Lightbulb className="size-5" />
          </span>
          <span className="min-w-0">
            <span className="block text-sm font-semibold text-foreground">
              {lang === "ar" ? "الاقتراحات" : "Suggestions"}
            </span>
            <span className="block truncate text-xs text-muted-foreground">
              {lang === "ar" ? "اقترح ميزة أو أبلغ عن مشكلة" : "Suggest a feature or report an issue"}
            </span>
          </span>
          <ArrowUpRight className="ms-auto size-4 shrink-0 text-muted-foreground transition-colors group-hover:text-[var(--apple-blue)]" />
        </Link>
      </div>

      {/* Profile details */}
      <div className="mt-6">
        <SectionHeading
          icon={UserRound}
          title={lang === "ar" ? "بيانات الملف" : "Profile details"}
          subtitle={
            lang === "ar"
              ? "اسمك الظاهر وبريدك الإلكتروني."
              : "Your display name and email address."
          }
        />
      </div>

      <Card className="mt-3 border-border bg-card backdrop-blur-sm">
        <CardContent className="p-6">
          <div className="mb-5 border-b border-border pb-5">
            <p className="mb-2 text-xs font-medium text-muted-foreground">
              {lang === "ar" ? "الصورة الشخصية" : "Profile photo"}
            </p>
            <AvatarUploader name={user.name} src={user.avatar_url} />
          </div>
          <form onSubmit={saveDetails} className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="profile-name" className="text-sm font-medium text-foreground">
                {lang === "ar" ? "الاسم" : "Display name"}
              </label>
              <Input
                id="profile-name"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={lang === "ar" ? "اسمك كما تريد ظهوره" : "Your display name"}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="profile-email" className="text-sm font-medium text-foreground">
                {lang === "ar" ? "البريد الإلكتروني" : "Email"}
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  id="profile-email"
                  type="email"
                  dir="ltr"
                  autoComplete="email"
                  required
                  className="ps-8"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
              <p className="text-[11px] text-muted-foreground">
                {lang === "ar"
                  ? "بريدك ظاهر لك فقط ولا يظهر لأي عضو آخر."
                  : "Your email is visible only to you, never to other members."}
              </p>
            </div>

            {emailChanging && (
              <PasswordField
                id="profile-email-password"
                label={lang === "ar" ? "كلمة المرور الحالية" : "Current password"}
                value={emailPassword}
                onChange={setEmailPassword}
                autoComplete="current-password"
                hint={
                  lang === "ar"
                    ? "لتأكيد تغيير البريد الإلكتروني."
                    : "To confirm the email change."
                }
              />
            )}

            {detailsError && <ErrorNote>{detailsError}</ErrorNote>}

            <Button
              type="submit"
              disabled={updateProfile.isPending}
              className="w-fit gap-2"
            >
              {updateProfile.isPending ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Save className="size-4" />
              )}
              {lang === "ar" ? "حفظ البيانات" : "Save changes"}
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* Account security */}
      <div className="mt-8">
        <SectionHeading
          icon={ShieldCheck}
          title={lang === "ar" ? "أمان الحساب" : "Account security"}
          subtitle={
            lang === "ar"
              ? "غيّر كلمة المرور وفعّل التحقق بخطوتين."
              : "Change your password and manage two-factor authentication."
          }
        />
      </div>

      <Card className="mt-3 border-border bg-card backdrop-blur-sm">
        <CardContent className="p-6">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <KeyRound className="size-4 text-[var(--apple-blue)]" />
            {lang === "ar" ? "تغيير كلمة المرور" : "Change password"}
          </h3>
          <p className="mt-1 text-xs text-muted-foreground">
            {lang === "ar"
              ? "أدخل كلمة المرور الحالية ثم كلمة مرور جديدة. سيتم تسجيل الخروج من الأجهزة الأخرى."
              : "Enter your current password, then a new one. Other devices will be signed out."}
          </p>

          <form onSubmit={savePassword} className="mt-4 flex flex-col gap-4">
            <PasswordField
              id="security-current"
              label={lang === "ar" ? "كلمة المرور الحالية" : "Current password"}
              value={currentPassword}
              onChange={setCurrentPassword}
              autoComplete="current-password"
            />
            <PasswordField
              id="security-new"
              label={lang === "ar" ? "كلمة المرور الجديدة" : "New password"}
              value={newPassword}
              onChange={setNewPassword}
              autoComplete="new-password"
              hint={
                lang === "ar"
                  ? "8 أحرف على الأقل، وتحتوي على حروف وأرقام."
                  : "At least 8 characters, including letters and numbers."
              }
            />
            <PasswordField
              id="security-confirm"
              label={lang === "ar" ? "تأكيد كلمة المرور الجديدة" : "Confirm new password"}
              value={confirmPassword}
              onChange={setConfirmPassword}
              autoComplete="new-password"
            />

            {securityError && <ErrorNote>{securityError}</ErrorNote>}

            <Button type="submit" disabled={updateProfile.isPending} className="w-fit gap-2">
              {updateProfile.isPending ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <KeyRound className="size-4" />
              )}
              {lang === "ar" ? "تحديث كلمة المرور" : "Update password"}
            </Button>
          </form>
        </CardContent>
      </Card>

      <div className="mt-3">
        <MfaManager variant="account" />
      </div>

      {/* Personalisation */}
      <div className="mt-8">
        <SectionHeading
          icon={SlidersHorizontal}
          title={lang === "ar" ? "التفضيلات" : "Preferences"}
          subtitle={
            lang === "ar"
              ? "اللغة والمظهر والإشعارات والخصوصية — تُحفظ في حسابك."
              : "Language, appearance, notifications and privacy — saved to your account."
          }
        />
      </div>
      <div className="mt-3">
        <PreferencesPanel />
      </div>

      {/* Data & account controls */}
      <div className="mt-8">
        <SectionHeading
          icon={Database}
          title={lang === "ar" ? "بياناتك وحسابك" : "Your data & account"}
          subtitle={
            lang === "ar"
              ? "نزّل نسخة من بياناتك أو احذف حسابك نهائيًا."
              : "Download a copy of your data or permanently delete your account."
          }
        />
      </div>
      <div className="mt-3">
        <DataControls />
      </div>
    </div>
  );
}

function PasswordField({
  id,
  label,
  value,
  onChange,
  autoComplete,
  hint,
  placeholder,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete?: string;
  hint?: string;
  placeholder?: string;
}) {
  const [show, setShow] = useState(false);
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium text-foreground">
        {label}
      </label>
      <div className="relative">
        <Input
          id={id}
          type={show ? "text" : "password"}
          dir="ltr"
          autoComplete={autoComplete}
          value={value}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
          className="pe-9"
        />
        <button
          type="button"
          onClick={() => setShow((s) => !s)}
          aria-label={show ? "Hide password" : "Show password"}
          aria-pressed={show}
          className="absolute end-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
        >
          {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
        </button>
      </div>
      {hint && <p className="text-[11px] text-muted-foreground">{hint}</p>}
    </div>
  );
}

function ErrorNote({ children }: { children: React.ReactNode }) {
  return (
    <p
      role="alert"
      className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-400"
    >
      {children}
    </p>
  );
}
