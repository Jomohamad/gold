"use client";

import { useState } from "react";
import Link from "next/link";
import { Cookie, Settings2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useLanguage } from "@/contexts/language-context";
import {
  CONSENT_CATEGORIES,
  type ConsentChoice,
  type ConsentState,
} from "@/lib/consent";
import { useConsent } from "@/components/consent/consent-provider";
import { cn } from "@/lib/utils";

/**
 * Banner + preferences dialog for cookie choices.
 *
 * The banner appears once per browser (or whenever the stored version changes)
 * and never blocks the page. "Reject optional" is exactly as prominent as
 * "Accept all" and leaves only the necessary category enabled. The wording only
 * describes what this site actually stores; it is not a claim of legal
 * compliance in every jurisdiction.
 */
export function CookieConsent() {
  const { lang } = useLanguage();
  const isAr = lang === "ar";
  const {
    consent,
    ready,
    settingsOpen,
    openSettings,
    closeSettings,
    acceptAll,
    rejectOptional,
    saveChoice,
  } = useConsent();

  if (!ready) return null;

  const showBanner = !consent && !settingsOpen;

  return (
    <>
      {showBanner && (
        <div
          role="region"
          aria-label={isAr ? "إعدادات ملفات تعريف الارتباط" : "Cookie settings"}
          className="fixed inset-x-3 bottom-3 z-[80] mx-auto max-w-3xl sm:inset-x-4 sm:bottom-4"
        >
          <div className="overflow-hidden rounded-[28px] border border-border bg-popover p-4 sm:p-5">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
              <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-secondary text-[var(--apple-blue)]">
                <Cookie className="size-5" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-foreground">
                  {isAr ? "اختياراتك الخاصة بالخصوصية" : "Your privacy choices"}
                </p>
                <p className="mt-1 text-pretty text-xs leading-relaxed text-muted-foreground sm:text-sm">
                  {isAr
                    ? "نستخدم ملفات تعريف ارتباط ضرورية لتشغيل الموقع وتسجيل الدخول. ويمكنك السماح اختياريًا بإحصاءات التحليل والإعلانات. لا نحمّل أي إعلان أو تتبع قبل موافقتك. "
                    : "We use necessary cookies to run the site and keep you signed in. You can optionally allow analytics and advertising. No ad or tracking script loads before you agree. "}
                  <Link href="/privacy" className="font-medium text-[var(--apple-blue)] underline-offset-2 hover:underline">
                    {isAr ? "سياسة الخصوصية" : "Privacy policy"}
                  </Link>
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button size="sm" className="bg-[var(--apple-pricing-blue)] text-white hover:bg-[color-mix(in_srgb,var(--apple-pricing-blue)_90%,black)]" onClick={() => acceptAll()}>
                    {isAr ? "قبول الكل" : "Accept all"}
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => rejectOptional()}>
                    {isAr ? "رفض الاختياري" : "Reject optional"}
                  </Button>
                  <Button size="sm" variant="ghost" className="gap-1.5" onClick={openSettings}>
                    <Settings2 className="size-3.5" />
                    {isAr ? "تخصيص" : "Customize"}
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {settingsOpen && (
        <PreferencesDialog
          consent={consent}
          onClose={closeSettings}
          onSave={saveChoice}
          onReject={rejectOptional}
          onAccept={acceptAll}
        />
      )}
    </>
  );
}

/**
 * Mounted fresh each time the dialog opens, so the checkboxes start from the
 * stored choice without an effect that copies props into state.
 */
function PreferencesDialog({
  consent,
  onClose,
  onSave,
  onReject,
  onAccept,
}: {
  consent: ConsentState | null;
  onClose: () => void;
  onSave: (choice: ConsentChoice) => void;
  onReject: () => void;
  onAccept: () => void;
}) {
  const { lang } = useLanguage();
  const isAr = lang === "ar";
  const [choice, setChoice] = useState<ConsentChoice>(() => ({
    functional: consent?.functional === true,
    analytics: consent?.analytics === true,
    marketing: consent?.marketing === true,
  }));

  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <Cookie className="size-4 text-[var(--apple-blue)]" />
            {isAr ? "إعدادات ملفات تعريف الارتباط" : "Cookie settings"}
          </DialogTitle>
          <DialogDescription className="text-pretty leading-relaxed">
            {isAr
              ? "اختر الفئات التي تسمح بها. الفئة الضرورية مفعّلة دائمًا، ويمكنك تغيير اختيارك في أي وقت من رابط إعدادات الكوكيز في التذييل."
              : "Choose the categories you allow. Necessary is always on, and you can change your choice at any time from the Cookie Settings link in the footer."}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2.5">
          {CONSENT_CATEGORIES.map((category) => {
            const checked =
              category.locked || category.key === "necessary"
                ? true
                : choice[category.key as Exclude<typeof category.key, "necessary">];
            return (
              <label
                key={category.key}
                className={cn(
                  "flex cursor-pointer items-start gap-3 rounded-xl border border-border bg-card p-3 transition-colors",
                  category.locked ? "cursor-default opacity-90" : "hover:border-[var(--apple-blue)]/40"
                )}
              >
                <input
                  type="checkbox"
                  className="mt-0.5 size-4 shrink-0 accent-[var(--apple-blue)]"
                  checked={checked}
                  disabled={category.locked}
                  onChange={(event) => {
                    if (category.locked) return;
                    const key = category.key as Exclude<typeof category.key, "necessary">;
                    setChoice((previous) => ({ ...previous, [key]: event.target.checked }));
                  }}
                />
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-foreground">
                    {isAr ? category.ar : category.en}
                    {category.locked && (
                      <span className="ms-2 text-[10px] font-normal uppercase tracking-wide text-muted-foreground">
                        {isAr ? "دائمًا" : "Always on"}
                      </span>
                    )}
                  </span>
                  <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">
                    {isAr ? category.descriptionAr : category.descriptionEn}
                  </span>
                </span>
              </label>
            );
          })}
        </div>

        <DialogFooter className="gap-2">
          <Button variant="outline" size="sm" onClick={onReject}>
            {isAr ? "رفض الاختياري" : "Reject optional"}
          </Button>
          <Button variant="secondary" size="sm" onClick={() => onSave(choice)}>
            {isAr ? "حفظ اختياري" : "Save my choices"}
          </Button>
          <Button size="sm" className="bg-[var(--apple-pricing-blue)] text-white hover:bg-[color-mix(in_srgb,var(--apple-pricing-blue)_90%,black)]" onClick={onAccept}>
            {isAr ? "قبول الكل" : "Accept all"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
