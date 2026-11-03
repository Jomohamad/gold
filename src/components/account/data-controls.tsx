"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Download, Loader2, Trash2 } from "lucide-react";
import toast from "react-hot-toast";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useLanguage } from "@/contexts/language-context";

/**
 * Data export and account deletion.
 *
 * Export is a direct download from `/api/account/export`, which only includes
 * the signed-in member's own rows. Deletion requires the current password and
 * an explicit typed confirmation; it is a server-side soft delete that keeps
 * forum posts (so threads do not break) while anonymising and disabling the
 * account.
 */
export function DataControls() {
  const { lang } = useLanguage();
  const isAr = lang === "ar";
  const router = useRouter();
  const queryClient = useQueryClient();

  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [password, setPassword] = useState("");
  const [phrase, setPhrase] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");

  const confirmWord = isAr ? "حذف" : "DELETE";

  const exportData = async () => {
    setExporting(true);
    setExportError("");
    try {
      const response = await fetch("/api/account/export", { cache: "no-store" });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error((data as { error?: string }).error ?? `HTTP ${response.status}`);
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `egoldlive-account-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success(isAr ? "تم تنزيل بياناتك" : "Your data was downloaded");
    } catch (error) {
      setExportError(
        error instanceof Error ? error.message : isAr ? "تعذّر تصدير البيانات" : "Could not export your data"
      );
    } finally {
      setExporting(false);
    }
  };

  const deleteAccount = async () => {
    if (deleting) return;
    setDeleteError("");
    if (!password) {
      setDeleteError(isAr ? "أدخل كلمة المرور." : "Enter your password.");
      return;
    }
    if (phrase.trim().toUpperCase() !== confirmWord) {
      setDeleteError(
        isAr ? `اكتب «${confirmWord}» للتأكيد.` : `Type “${confirmWord}” to confirm.`
      );
      return;
    }
    setDeleting(true);
    try {
      const response = await fetch("/api/account/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error((data as { error?: string }).error ?? "Request failed");
      }
      try {
        localStorage.removeItem("egold_saved_items_v1");
      } catch {}
      queryClient.setQueryData(["user", "me"], null);
      queryClient.clear();
      toast.success(isAr ? "تم حذف حسابك" : "Your account was deleted");
      router.replace("/");
    } catch (error) {
      setDeleteError(
        error instanceof Error
          ? error.message
          : isAr
            ? "تعذّر حذف الحساب"
            : "Could not delete the account"
      );
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="grid gap-4">
      <Card className="border-border bg-card backdrop-blur-sm">
        <CardContent className="p-6">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <Download className="size-4 text-[var(--apple-blue)]" />
            {isAr ? "تصدير بياناتي" : "Export my data"}
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            {isAr
              ? "ملف JSON يحتوي على ملفك وتفضيلاتك ومفضلاتك ومشاركاتك وتعليقاتك وإعجاباتك. لا يتضمن كلمة المرور أو الأسرار الأمنية."
              : "A JSON file with your profile, preferences, saved items, posts, comments and likes. It never includes your password or security secrets."}
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="mt-3 gap-1.5"
            onClick={() => void exportData()}
            disabled={exporting}
          >
            {exporting ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}
            {isAr ? "تنزيل نسخة" : "Download a copy"}
          </Button>
          {exportError && (
            <p role="alert" className="mt-2 text-xs text-red-400">
              {exportError}
            </p>
          )}
        </CardContent>
      </Card>

      <Card className="border-red-500/25 bg-red-500/[0.03]">
        <CardContent className="p-6">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-red-400">
            <AlertTriangle className="size-4" />
            {isAr ? "حذف الحساب" : "Delete account"}
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            {isAr
              ? "يُعطّل الحساب ويُنزع اسمك وبريدك، وتُحذف تفضيلاتك ومفضلاتك وإشعاراتك واشتراكات Push. تبقى المشاركات والتعليقات لعدم كسر سياق المجتمع، لكنها ستظهر باسم «عضو محذوف»."
              : "The account is disabled and your name and email are removed. Your preferences, favourites, notifications and push subscriptions are deleted. Posts and comments stay so community threads keep their context, but they appear as “Deleted member”."}
          </p>

          {!confirming ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="mt-3 gap-1.5 border-red-500/40 text-red-400 hover:bg-red-500/10"
              onClick={() => setConfirming(true)}
            >
              <Trash2 className="size-4" />
              {isAr ? "أريد حذف حسابي" : "I want to delete my account"}
            </Button>
          ) : (
            <div className="mt-3 flex flex-col gap-3 rounded-lg border border-red-500/30 bg-background p-3">
              <label className="flex flex-col gap-1.5">
                <span className="text-xs font-medium text-foreground">
                  {isAr ? "كلمة المرور الحالية" : "Current password"}
                </span>
                <Input
                  type="password"
                  dir="ltr"
                  autoComplete="current-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="text-xs font-medium text-foreground">
                  {isAr ? `اكتب «${confirmWord}» للتأكيد` : `Type “${confirmWord}” to confirm`}
                </span>
                <Input
                  value={phrase}
                  onChange={(event) => setPhrase(event.target.value)}
                  autoComplete="off"
                />
              </label>
              {deleteError && (
                <p role="alert" className="text-xs text-red-400">
                  {deleteError}
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  className="gap-1.5 bg-red-600 text-white hover:bg-red-700"
                  onClick={() => void deleteAccount()}
                  disabled={deleting}
                >
                  {deleting ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
                  {isAr ? "تأكيد الحذف" : "Confirm deletion"}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setConfirming(false);
                    setPassword("");
                    setPhrase("");
                    setDeleteError("");
                  }}
                  disabled={deleting}
                >
                  {isAr ? "إلغاء" : "Cancel"}
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
