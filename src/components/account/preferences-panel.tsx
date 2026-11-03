"use client";

import { useEffect, useRef, useState } from "react";
import { Bell, Globe, Lock, Moon, Palette, ShieldCheck, Sun, SunMoon } from "lucide-react";
import toast from "react-hot-toast";
import { Card, CardContent } from "@/components/ui/card";
import { useLanguage } from "@/contexts/language-context";
import { usePreferences } from "@/hooks/use-personalization";
import { applyTheme, THEME_KEY, type ThemeName } from "@/lib/theme";
import { cn } from "@/lib/utils";
import type { UserPreferencesPatch } from "@/lib/user-preferences";

type ToggleKey = Extract<
  keyof UserPreferencesPatch,
  `notification_${string}` | `privacy_${string}`
>;

function Toggle({
  checked,
  onChange,
  label,
  description,
  disabled,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  description?: string;
  disabled?: boolean;
}) {
  return (
    <div className="flex items-start justify-between gap-4 py-3">
      <div className="min-w-0">
        <p className="text-sm font-medium text-foreground">{label}</p>
        {description && <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn(
          "relative mt-0.5 h-6 w-11 shrink-0 rounded-full border transition-colors focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none disabled:opacity-50",
          checked ? "border-[var(--apple-blue)]/50 bg-[var(--apple-blue)]/80" : "border-border bg-muted"
        )}
      >
        <span
          className={cn(
            "absolute top-0.5 size-4.5 rounded-full bg-white shadow transition-all",
            checked ? "start-[1.4rem]" : "start-0.5"
          )}
        />
      </button>
    </div>
  );
}

function readStoredTheme(): ThemeName | "system" {
  if (typeof window === "undefined") return "system";
  try {
    const stored = localStorage.getItem(THEME_KEY);
    return stored === "light" || stored === "dark" ? stored : "system";
  } catch {
    return "system";
  }
}

/**
 * Language, theme, notification and privacy choices for the signed-in member.
 *
 * Saving is per-toggle and only sends the field that changed, so two devices
 * editing different settings cannot overwrite each other with stale values.
 */
export function PreferencesPanel() {
  const { lang, setLang } = useLanguage();
  const isAr = lang === "ar";
  const { preferences, update, isSaving, isLoading, signedIn } = usePreferences();
  const appliedServerLanguage = useRef(false);
  const [theme, setTheme] = useState<ThemeName | "system">(readStoredTheme);

  // Apply the account's saved language once when it loads from another device.
  // A local choice made before sign-in is only replaced when the account has an
  // explicit preference.
  useEffect(() => {
    if (appliedServerLanguage.current || isLoading || !signedIn) return;
    if (preferences.language && preferences.language !== lang) {
      appliedServerLanguage.current = true;
      setLang(preferences.language);
    }
  }, [preferences.language, isLoading, signedIn, lang, setLang]);

  const save = async (patch: UserPreferencesPatch, messageAr: string, messageEn: string) => {
    try {
      await update(patch);
      toast.success(isAr ? messageAr : messageEn);
    } catch {
      toast.error(isAr ? "تعذّر حفظ التفضيل" : "Could not save the preference");
    }
  };

  const chooseTheme = (next: ThemeName | "system") => {
    setTheme(next);
    if (next === "system") {
      try {
        localStorage.removeItem(THEME_KEY);
      } catch {}
      void save({ theme: "" }, "سيتبع النظام", "Following the system theme");
      return;
    }
    applyTheme(next);
    void save({ theme: next }, "تم تحديث المظهر", "Theme updated");
  };

  const chooseLanguage = (next: "ar" | "en") => {
    setLang(next);
    void save({ language: next }, "تم تحديث اللغة", "Language updated");
  };

  const toggle = (key: ToggleKey, checked: boolean, labelAr: string, labelEn: string) => {
    void save({ [key]: checked }, labelAr, labelEn);
  };

  if (!signedIn) {
    return (
      <Card className="border-border bg-card">
        <CardContent className="flex items-center gap-2 p-6 text-sm text-muted-foreground">
          <Lock className="size-4" />
          {isAr
            ? "سجّل الدخول لحفظ تفضيلاتك ومزامنتها بين أجهزتك."
            : "Sign in to save your preferences and sync them across devices."}
        </CardContent>
      </Card>
    );
  }

  const themeChoice = preferences.theme || (theme === "system" ? "" : theme);

  return (
    <div className="grid gap-4">
      <Card className="border-border bg-card backdrop-blur-sm">
        <CardContent className="p-6">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <Palette className="size-4 text-[var(--apple-blue)]" />
            {isAr ? "اللغة والمظهر" : "Language & appearance"}
          </h3>

          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <p className="mb-2 flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <Globe className="size-3.5" />
                {isAr ? "اللغة" : "Language"}
              </p>
              <div className="inline-flex rounded-lg border border-border p-0.5">
                {(["ar", "en"] as const).map((code) => (
                  <button
                    key={code}
                    type="button"
                    onClick={() => chooseLanguage(code)}
                    disabled={isSaving}
                    aria-pressed={lang === code}
                    className={cn(
                      "rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
                      lang === code ? "bg-[var(--apple-pricing-blue)] text-white" : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    {code === "ar" ? "العربية" : "English"}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <p className="mb-2 flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <SunMoon className="size-3.5" />
                {isAr ? "المظهر" : "Theme"}
              </p>
              <div className="inline-flex rounded-lg border border-border p-0.5">
                {[
                  { value: "" as const, ar: "النظام", en: "System", icon: SunMoon },
                  { value: "light" as const, ar: "فاتح", en: "Light", icon: Sun },
                  { value: "dark" as const, ar: "داكن", en: "Dark", icon: Moon },
                ].map((option) => {
                  const Icon = option.icon;
                  return (
                    <button
                      key={option.en}
                      type="button"
                      onClick={() => chooseTheme(option.value === "" ? "system" : option.value)}
                      disabled={isSaving}
                      aria-pressed={themeChoice === option.value}
                      className={cn(
                        "inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors",
                        themeChoice === option.value
                          ? "bg-[var(--apple-pricing-blue)] text-white"
                          : "text-muted-foreground hover:text-foreground"
                      )}
                    >
                      <Icon className="size-3.5" />
                      {isAr ? option.ar : option.en}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card className="border-border bg-card backdrop-blur-sm">
        <CardContent className="p-6">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <Bell className="size-4 text-[var(--apple-blue)]" />
            {isAr ? "الإشعارات" : "Notifications"}
          </h3>
          <div className="mt-2 divide-y divide-border/50">
            <Toggle
              checked={preferences.notification_in_app}
              disabled={isSaving}
              onChange={(checked) =>
                toggle(
                  "notification_in_app",
                  checked,
                  "تم تحديث إشعارات الموقع",
                  "In-app notifications updated"
                )
              }
              label={isAr ? "إشعارات داخل الموقع" : "In-app notifications"}
              description={isAr ? "تظهر في جرس الإشعارات أعلى الصفحة." : "Shown in the bell at the top of the site."}
            />
            <Toggle
              checked={preferences.notification_push}
              disabled={isSaving}
              onChange={(checked) =>
                toggle(
                  "notification_push",
                  checked,
                  "تم تحديث إشعارات المتصفح",
                  "Browser notifications updated"
                )
              }
              label={isAr ? "إشعارات المتصفح (Push)" : "Browser push notifications"}
              description={
                isAr
                  ? "تتطلب إذن المتصفح — يمكنك إدارته من إعدادات المتصفح."
                  : "Requires browser permission — manage it in your browser settings."
              }
            />
            <Toggle
              checked={preferences.notification_price_alerts}
              disabled={isSaving}
              onChange={(checked) =>
                toggle(
                  "notification_price_alerts",
                  checked,
                  "تم تحديث تنبيهات الأسعار",
                  "Price alerts updated"
                )
              }
              label={isAr ? "تنبيهات الأسعار" : "Price alerts"}
              description={
                isAr ? "تنبيه عند بلوغ السعر الذي حددته." : "Notify you when a price you set is reached."
              }
            />
          </div>
        </CardContent>
      </Card>

      <Card className="border-border bg-card backdrop-blur-sm">
        <CardContent className="p-6">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <ShieldCheck className="size-4 text-[var(--apple-blue)]" />
            {isAr ? "الخصوصية" : "Privacy"}
          </h3>
          <div className="mt-2 divide-y divide-border/50">
            <Toggle
              checked={preferences.privacy_show_activity}
              disabled={isSaving}
              onChange={(checked) =>
                toggle(
                  "privacy_show_activity",
                  checked,
                  "تم تحديث خصوصية النشاط",
                  "Activity privacy updated"
                )
              }
              label={isAr ? "إظهار نشاطي للآخرين" : "Show my activity to others"}
              description={
                isAr
                  ? "يظهر عدد مشاركاتك وتعليقاتك في صفحتك العامة."
                  : "Shows your post and comment counts on your public profile."
              }
            />
            <Toggle
              checked={preferences.privacy_show_profile}
              disabled={isSaving}
              onChange={(checked) =>
                toggle(
                  "privacy_show_profile",
                  checked,
                  "تم تحديث خصوصية الملف",
                  "Profile privacy updated"
                )
              }
              label={isAr ? "إظهار ملفي في المجتمع" : "Show my profile in the community"}
              description={
                isAr
                  ? "اسمك فقط — بريدك الإلكتروني لا يظهر أبدًا."
                  : "Your display name only — your email is never shown."
              }
            />
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
