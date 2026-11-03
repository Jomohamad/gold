"use client";

import { useState } from "react";
import { Lightbulb, CheckCircle2, Loader2, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { TurnstileWidget } from "@/components/turnstile/TurnstileWidget";
import { useLanguage } from "@/contexts/language-context";
import { SUGGESTION_CONTENT_MAX, AUTHOR_NAME_MAX } from "@/lib/community";
import api from "@/lib/api";
import toast from "react-hot-toast";

export function SuggestionsContent() {
  const { lang } = useLanguage();
  const [content, setContent] = useState("");
  const [authorName, setAuthorName] = useState("");
  const [turnstileToken, setTurnstileToken] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const turnstileConfigured = Boolean(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY);

  const handleSubmit = async () => {
    if (content.trim().length < 5) {
      toast.error(lang === "ar" ? "يرجى كتابة اقتراحك أولاً" : "Please write your suggestion first");
      return;
    }
    if (!authorName.trim()) {
      toast.error(lang === "ar" ? "الاسم مطلوب" : "Name is required");
      return;
    }
    if (turnstileConfigured && !turnstileToken) {
      toast.error(lang === "ar" ? "يرجى إكمال التحقق البشري" : "Please complete human verification");
      return;
    }

    setSubmitting(true);
    try {
      await api.post("/suggestions", {
        content: content.trim().slice(0, SUGGESTION_CONTENT_MAX),
        author_name: authorName.trim().slice(0, AUTHOR_NAME_MAX),
        turnstileToken,
      });
      toast.success(
        lang === "ar"
          ? "شكراً لك! تم إرسال اقتراحك للمراجعة"
          : "Thank you! Your suggestion has been submitted for review."
      );
      setDone(true);
    } catch (error: unknown) {
      const msg =
        (error as { response?: { data?: { error?: string } } })?.response?.data?.error ||
        (lang === "ar" ? "تعذر الإرسال. حاول مرة أخرى لاحقاً" : "Could not submit. Try again later.");
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  if (done) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="bg-card flex flex-col items-center justify-center gap-4 rounded-2xl border border-border p-12 text-center">
          <CheckCircle2 className="size-12 text-[var(--apple-blue)]" />
          <h1 className="text-[21px] leading-snug font-semibold tracking-[-0.02em] text-foreground">
            {lang === "ar" ? "تم استلام اقتراحك" : "Suggestion received"}
          </h1>
          <p className="text-sm text-muted-foreground">
            {lang === "ar"
              ? "سيراجع فريقنا اقتراحك وسنعمل على تنفيذه إن أمكن."
              : "Our team will review your suggestion and act on it when possible."}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex items-center gap-3">
        <div className="flex size-10 items-center justify-center rounded-full bg-secondary">
          <Lightbulb className="size-5 text-[var(--apple-blue)]" />
        </div>
        <div>
          <h1 className="text-[28px] leading-[1.1] font-semibold tracking-[-0.02em] text-foreground">
            {lang === "ar" ? "اقتراحات وملاحظات" : "Suggestions & Feedback"}
          </h1>
          <p className="text-sm text-muted-foreground">
            {lang === "ar"
              ? "ساعدنا في تحسين الموقع بإرسال اقتراحاتك لنا"
              : "Help us improve the site by sending us your suggestions"}
          </p>
        </div>
      </div>

      <div className="bg-card mt-8 flex flex-col gap-4 rounded-2xl border border-border p-6">
        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-medium text-muted-foreground">
            {lang === "ar" ? "الاسم *" : "Name *"}
          </label>
          <Input
            placeholder={lang === "ar" ? "اسمك" : "Your name"}
            value={authorName}
            onChange={(e) => setAuthorName(e.target.value.slice(0, AUTHOR_NAME_MAX))}
            maxLength={AUTHOR_NAME_MAX}
            className="h-9"
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-medium text-muted-foreground">
            {lang === "ar" ? "اقتراحك *" : "Your suggestion *"}
          </label>
          <textarea
            placeholder={
              lang === "ar"
                ? "اكتب اقتراحك هنا... مثال: إضافة عيار جديد، تحسين الحاسبات، صفحة جديدة..."
                : "Write your suggestion here... e.g. add a new karat, improve calculators, new page..."
            }
            value={content}
            onChange={(e) => setContent(e.target.value.slice(0, SUGGESTION_CONTENT_MAX))}
            maxLength={SUGGESTION_CONTENT_MAX}
            rows={8}
            dir="auto"
            className="flex w-full resize-none rounded-lg border border-input bg-transparent px-3 py-2.5 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
          />
          <p className="text-[11px] text-muted-foreground/60">
            {content.length.toLocaleString("en-US")} / {SUGGESTION_CONTENT_MAX.toLocaleString("en-US")}
          </p>
        </div>

        {turnstileConfigured && (
          <div className="flex justify-center">
            <TurnstileWidget onVerify={setTurnstileToken} onExpire={() => setTurnstileToken("")} language={lang} />
          </div>
        )}

        <div className="flex justify-end">
          <Button
            onClick={handleSubmit}
            disabled={submitting || !content.trim() || !authorName.trim()}
            className="gap-1.5 bg-[var(--apple-pricing-blue)] text-white hover:bg-[color-mix(in_srgb,var(--apple-pricing-blue)_88%,black)] font-medium"
          >
            {submitting ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
            {lang === "ar" ? "إرسال الاقتراح" : "Submit suggestion"}
          </Button>
        </div>
      </div>
    </div>
  );
}