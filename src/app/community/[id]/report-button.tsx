"use client";

import { useState } from "react";
import { Flag } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { TurnstileWidget } from "@/components/turnstile/TurnstileWidget";
import { useLanguage } from "@/contexts/language-context";
import api from "@/lib/api";
import toast from "react-hot-toast";

const REPORT_REASONS = [
  "محتوى مسيء أو غير لائق",
  "معلومات مضللة",
  "روابط خبيثة أو احتيال",
  "محتوى مخالف للقوانين",
  "أخرى",
];

export function ReportButton({ postId }: { postId: number }) {
  const { lang, t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [name, setName] = useState("");
  const [turnstileToken, setTurnstileToken] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const turnstileConfigured = Boolean(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY);

  const handleSubmit = async () => {
    if (!reason) {
      toast.error("يرجى اختيار سبب البلاغ");
      return;
    }
    if (turnstileConfigured && !turnstileToken) {
      toast.error("يرجى إكمال التحقق البشري");
      return;
    }
    setSubmitting(true);
    try {
      await api.post(`/community/${postId}/report`, {
        reason,
        author_name: name,
        turnstileToken,
      });
      toast.success("تم إرسال البلاغ، شكراً لمساعدتك في الحفاظ على أمان المجتمع");
      setOpen(false);
      setReason("");
      setName("");
      setTurnstileToken("");
    } catch (error: unknown) {
      const msg =
        (error as { response?: { data?: { error?: string } } })?.response?.data?.error ||
        "تعذر إرسال البلاغ. حاول مرة أخرى لاحقاً";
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
          ابلاغ عن محتوى
        </Button>
      )}

      {open && (
        <div className="glass w-full max-w-sm rounded-xl border border-border/40 p-4">
          <p className="mb-2 text-xs font-medium text-muted-foreground">الإبلاغ عن هذا المحتوى</p>
          <div className="flex flex-col gap-2">
            <select
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="flex h-9 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
            >
              <option value="">{lang === "ar" ? "اختر السبب..." : "Select a reason..."}</option>
              {REPORT_REASONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
            <Input
              placeholder={lang === "ar" ? "اسمك (اختياري)" : "Your name (optional)"}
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
                إلغاء
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}