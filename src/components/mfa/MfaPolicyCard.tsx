"use client";

import { useState } from "react";
import { Loader2, ShieldAlert, ShieldCheck } from "lucide-react";
import toast from "react-hot-toast";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useAdminAccess } from "@/app/admin/access-context";
import { useAdminSettings } from "@/hooks/use-gold";
import { useLanguage } from "@/contexts/language-context";

function PolicyToggle({
  enabled,
  disabled,
  onToggle,
}: {
  enabled: boolean;
  disabled: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={enabled}
      onClick={onToggle}
      disabled={disabled}
      className={
        "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-200 " +
        (enabled ? "bg-emerald-500" : "bg-muted border border-border") +
        (disabled ? " cursor-not-allowed opacity-40" : "")
      }
    >
      <span
        className={
          "absolute start-1 top-0.5 size-4 rounded-full bg-white shadow-sm transition-transform duration-200 " +
          (enabled ? "ltr:translate-x-5 rtl:-translate-x-5" : "translate-x-0")
        }
      />
    </button>
  );
}

/**
 * Owner-only controls for the two-factor authentication policy.
 *
 * These switches write the `mfa_required_for_owner` / `mfa_required_for_moderators`
 * settings, which the login routes read on the server. The server also refuses
 * writes to these keys from anyone but the owner, so hiding the controls is only
 * a convenience — the guarantee does not depend on the UI.
 */
export function MfaPolicyCard() {
  const { lang } = useLanguage();
  const { isOwner } = useAdminAccess();
  const { data: settings, isLoading, updateSettings } = useAdminSettings();
  const [confirmDisableOwner, setConfirmDisableOwner] = useState(false);

  const ownerRequired = (settings?.mfa_required_for_owner ?? "1") !== "0";
  const moderatorRequired = (settings?.mfa_required_for_moderators ?? "0") === "1";

  const isAr = lang === "ar";
  const pending = isLoading || updateSettings.isPending || settings === undefined;

  const save = (key: string, value: string, okAr: string, okEn: string) => {
    updateSettings.mutate(
      { [key]: value },
      {
        onSuccess: () => toast.success(isAr ? okAr : okEn),
        onError: () =>
          toast.error(
            isAr
              ? "تعذر حفظ التغيير. تأكد من صلاحياتك ثم أعد المحاولة."
              : "Could not save the change. Check your permissions and try again."
          ),
      }
    );
  };

  return (
    <Card className="border-border bg-card backdrop-blur-sm">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-sm">
          <ShieldCheck className="size-4 text-[var(--apple-blue)]" />
          {isAr ? "سياسة التحقق بخطوتين" : "Two-factor policy"}
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {!isOwner ? (
          <p className="text-xs text-muted-foreground">
            {isAr
              ? "تُدار سياسة التحقق بخطوتين بواسطة المالك فقط."
              : "The two-factor policy is managed by the owner only."}
          </p>
        ) : (
          <>
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <p className="text-sm font-medium text-foreground">
                  {isAr ? "إلزام حساب المالك" : "Require for the owner account"}
                </p>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  {isAr
                    ? "عند التشغيل يُطلب التحقق بخطوتين عند كل دخول لحساب المالك."
                    : "When on, the owner must pass a two-factor step on every sign-in."}
                </p>
              </div>
              <PolicyToggle
                enabled={ownerRequired}
                disabled={pending}
                onToggle={() => {
                  if (ownerRequired) setConfirmDisableOwner(true);
                  else save("mfa_required_for_owner", "1", "تم تفعيل الإلزام", "Requirement turned on");
                }}
              />
            </div>

            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <p className="text-sm font-medium text-foreground">
                  {isAr ? "إلزام حسابات المدراء" : "Require for moderator accounts"}
                </p>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  {isAr
                    ? "عند التشغيل يُطلب التحقق بخطوتين من كل حساب مدير."
                    : "When on, every moderator account must pass a two-factor step."}
                </p>
              </div>
              <PolicyToggle
                enabled={moderatorRequired}
                disabled={pending}
                onToggle={() =>
                  save(
                    "mfa_required_for_moderators",
                    moderatorRequired ? "0" : "1",
                    moderatorRequired ? "تم إلغاء الإلزام" : "تم تفعيل الإلزام",
                    moderatorRequired ? "Requirement turned off" : "Requirement turned on"
                  )
                }
              />
            </div>

            {updateSettings.isPending && (
              <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                <Loader2 className="size-3 animate-spin" />
                {isAr ? "جارٍ الحفظ…" : "Saving…"}
              </p>
            )}
          </>
        )}
      </CardContent>

      <Dialog open={confirmDisableOwner} onOpenChange={setConfirmDisableOwner}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ShieldAlert className="size-4 text-amber-500" />
              {isAr ? "إيقاف إلزام التحقق للمالك؟" : "Turn off owner 2FA requirement?"}
            </DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            {isAr
              ? "سيصبح التحقق بخطوتين اختيارياً لحساب المالك، ويمكن إيقافه من هذه الصفحة. يُنصح بإبقائه مفعّلاً."
              : "Two-factor becomes optional for the owner account and can be disabled from this page. Keeping it on is strongly recommended."}
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmDisableOwner(false)}>
              {isAr ? "إلغاء" : "Cancel"}
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                setConfirmDisableOwner(false);
                save("mfa_required_for_owner", "0", "تم إيقاف الإلزام", "Requirement turned off");
              }}
            >
              {isAr ? "إيقاف الإلزام" : "Turn off requirement"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
