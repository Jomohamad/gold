"use client";

import { useState } from "react";
import Link from "next/link";
import { Loader2, Save, UserCog } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { MfaManager } from "@/components/mfa/MfaManager";
import { useLanguage } from "@/contexts/language-context";
import {
  useCurrentUser,
  useUpdateProfile,
  errorMessage,
  type AccountUser,
} from "@/hooks/use-user";

/**
 * Edit the signed-in member's own details.
 *
 * Changing the email or the password requires the current password, which the
 * server enforces. The stored hash is never sent to or accepted from the client.
 */
export default function AccountProfilePage() {
  const { data: user, isLoading } = useCurrentUser();

  if (isLoading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <Loader2 className="size-6 animate-spin text-gold" />
      </div>
    );
  }

  // The form is mounted with a key instead of syncing its inputs from an effect,
  // so switching accounts can never leave a previous member's details on screen.
  return user ? <ProfileForm key={user.id} user={user} /> : <SignInPrompt />;
}

function SignInPrompt() {
  const { lang } = useLanguage();

  return (
    <div className="mx-auto flex min-h-[70vh] max-w-md flex-col items-center justify-center gap-4 px-4 text-center">
      <UserCog className="size-10 text-muted-foreground/40" />
      <p className="text-lg font-semibold text-foreground">
        {lang === "ar" ? "سجّل الدخول أولًا" : "Sign in first"}
      </p>
      <Button render={<Link href="/login?next=/account/profile" />}>
        {lang === "ar" ? "تسجيل الدخول" : "Sign in"}
      </Button>
    </div>
  );
}

function ProfileForm({ user }: { user: AccountUser }) {
  const { lang } = useLanguage();
  const updateProfile = useUpdateProfile();

  const [name, setName] = useState(user.name);
  const [email, setEmail] = useState(user.email);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [error, setError] = useState("");

  const emailChanging = email.trim().toLowerCase() !== user.email;
  const passwordChanging = newPassword.length > 0;

  const saveProfile = (event: React.FormEvent) => {
    event.preventDefault();
    if (updateProfile.isPending) return;
    setError("");
    updateProfile.mutate(
      {
        name: name.trim(),
        email: email.trim(),
        ...(emailChanging || passwordChanging ? { current_password: currentPassword } : {}),
        ...(passwordChanging ? { new_password: newPassword } : {}),
      },
      {
        onSuccess: (data) => {
          setCurrentPassword("");
          setNewPassword("");
          const updated = (data as { user: AccountUser | null }).user;
          if (updated) {
            setName(updated.name);
            setEmail(updated.email);
          }
        },
        onError: (err) =>
          setError(errorMessage(err, lang === "ar" ? "تعذر حفظ البيانات" : "Could not save")),
      }
    );
  };

  return (
    <div className="mx-auto max-w-xl px-4 py-8 sm:px-6 lg:px-8">
      <h1 className="flex items-center gap-2 text-2xl font-bold text-foreground">
        <UserCog className="size-6 text-gold" />
        {lang === "ar" ? "بيانات الحساب" : "Account details"}
      </h1>
      <p className="mt-1 text-sm text-muted-foreground">
        {lang === "ar"
          ? "يمكنك تعديل اسمك وبريدك وكلمة المرور."
          : "You can change your name, email and password."}
      </p>

      <Card className="mt-6 border-border/50 bg-card/50 backdrop-blur-sm">
        <CardContent className="p-6">
          <form onSubmit={saveProfile} className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="profile-name" className="text-sm font-medium text-foreground">
                {lang === "ar" ? "الاسم" : "Name"}
              </label>
              <Input
                id="profile-name"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="profile-email" className="text-sm font-medium text-foreground">
                {lang === "ar" ? "البريد الإلكتروني" : "Email"}
              </label>
              <Input
                id="profile-email"
                type="email"
                dir="ltr"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="profile-current" className="text-sm font-medium text-foreground">
                {lang === "ar" ? "كلمة المرور الحالية" : "Current password"}
              </label>
              <Input
                id="profile-current"
                type="password"
                dir="ltr"
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
              />
              <p className="text-[11px] text-muted-foreground">
                {lang === "ar"
                  ? "مطلوبة فقط إذا غيّرت البريد أو كلمة المرور."
                  : "Required only when you change your email or password."}
              </p>
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="profile-new" className="text-sm font-medium text-foreground">
                {lang === "ar" ? "كلمة مرور جديدة" : "New password"}
              </label>
              <Input
                id="profile-new"
                type="password"
                dir="ltr"
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder={lang === "ar" ? "اتركها فارغة للإبقاء عليها" : "Leave empty to keep it"}
              />
            </div>

            {error && (
              <p role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-400">
                {error}
              </p>
            )}

            <Button type="submit" disabled={updateProfile.isPending} className="w-fit gap-2">
              {updateProfile.isPending ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Save className="size-4" />
              )}
              {lang === "ar" ? "حفظ" : "Save"}
            </Button>
          </form>
        </CardContent>
      </Card>

      <div className="mt-6">
        <MfaManager variant="account" />
      </div>

      <p className="mt-4 text-xs text-muted-foreground">
        <Link href="/account" className="text-gold hover:underline">
          {lang === "ar" ? "← رجوع إلى حسابك" : "← Back to your account"}
        </Link>
      </p>
    </div>
  );
}