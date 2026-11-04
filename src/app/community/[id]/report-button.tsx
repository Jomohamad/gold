"use client";

import { useState } from "react";
import { Flag } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { TurnstileWidget } from "@/components/turnstile/TurnstileWidget";
import { useLanguage } from "@/contexts/language-context";
import api from "@/lib/api";
import toast from "react-hot-toast";

const REPORT_REASON_KEYS = [
  "community.report.reason.offensive",
  "community.report.reason.misleading",
  "community.report.reason.malicious",
  "community.report.reason.illegal",
  "community.report.reason.other",
];

export function ReportButton({ postId }: { postId: number }) {
  const { lang, t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [name, setName] = useState("");
  const [turnstileToken, setTurnstileToken] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const turnstileConfigured = Boolean(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY);
  const reasons = REPORT_REASON_KEYS.map((key) => t(key));

  const handleSubmit = async () => {
    if (!reason) {
      toast.error(t("community.report.reasonRequired"));
      return;
    }
    if (turnstileConfigured && !turnstileToken) {
      toast.error(t("community.turnstileRequired"));
      return;
    }
    setSubmitting(true);
    try {
      await api.post(`/community/${postId}/report`, {
        reason,
        author_name: name,
        turnstileToken,
      });
      toast.success(t("community.report.submitSuccess"));
      setOpen(false);
      setReason("");
      setName("");
      setTurnstileToken("");
    } catch (error: unknown) {
      const msg =
        (error as { response?: { data?: { error?: string } } })?.response?.data?.error ||
        t("community.report.submitError");
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex flex-col items-end gap-2">
      {!open && (
        <Button variant="ghost" size="sm" onClick={() => setOpen(true)} className="gap-1.5 text-muted-foreground">
          <Flag className="size-3.5" />
          {t("community.report.button")}
        </Button>
      )}

      {open && (
        <div className="bg-card w-full max-w-sm rounded-xl border border-border p-4">
          <p className="mb-2 text-xs font-medium text-muted-foreground">{t("community.report.heading")}</p>
          <div className="flex flex-col gap-2">
            <select
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="flex h-9 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
            >
              <option value="">{t("community.report.reasonPlaceholder")}</option>
              {reasons.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
            <Input
              placeholder={t("community.report.namePlaceholder")}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="h-9"
            />
            {turnstileConfigured && (
              <div className="flex justify-center">
                <TurnstileWidget onVerify={setTurnstileToken} onExpire={() => setTurnstileToken("")} language={lang} />
              </div>
            )}
            <div className="flex gap-2">
              <Button onClick={handleSubmit} disabled={submitting} size="sm" className="gap-1.5">
                <Flag className="size-3.5" />
                {submitting ? "..." : t("common.submit")}
              </Button>
              <Button variant="outline" size="sm" onClick={() => setOpen(false)}>
                {t("community.report.cancel")}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
