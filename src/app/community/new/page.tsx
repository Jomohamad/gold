"use client";

import { useState, useRef } from "react";
import Link from "next/link";
import { ArrowRight, Bold, Italic, Heading2, ImageUp, Eye, EyeOff, Loader2, PenSquare } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { TurnstileWidget } from "@/components/turnstile/TurnstileWidget";
import { CommunityRichContent } from "@/components/community/CommunityRichContent";
import { fileToDataUrl } from "@/lib/image-utils";
import { POST_TITLE_MAX, AUTHOR_NAME_MAX } from "@/lib/community";
import api from "@/lib/api";
import toast from "react-hot-toast";

const IMAGE_MAX_SIZE = 1_000_000;
const TOOLBAR_BTN =
  "flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground";

export default function NewCommunityPostPage() {
  const [title, setTitle] = useState("");
  const [authorName, setAuthorName] = useState("");
  const [content, setContent] = useState("");
  const [turnstileToken, setTurnstileToken] = useState("");
  const [preview, setPreview] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const turnstileConfigured = Boolean(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY);

  const insert = (text: string) => {
    const el = textareaRef.current;
    if (!el) return;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const next = content.slice(0, start) + text + content.slice(end);
    setContent(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + text.length, start + text.length);
    });
  };

  const wrap = (token: string, placeholder: string) => {
    const el = textareaRef.current;
    if (!el) return;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const sel = content.slice(start, end);
    const out = `${token}${sel || placeholder}${token}`;
    const next = content.slice(0, start) + out + content.slice(end);
    setContent(next);
    requestAnimationFrame(() => {
      el.focus();
      const cursorStart = start + token.length + (sel || placeholder).length;
      el.setSelectionRange(start + token.length, cursorStart);
    });
  };

  const handleImageUpload = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      toast.error("الصورة كبيرة جداً. الحد الأقصى 5 ميجابايت.");
      return;
    }
    try {
      const url = await fileToDataUrl(file, 1200);
      if (url.length > IMAGE_MAX_SIZE) {
        toast.error("الصورة كبيرة جداً بعد المعالجة.");
        return;
      }
      insert(`![image](${url})`);
    } catch {
      toast.error("تعذرت معالجة الصورة. حاول مرة أخرى.");
    }
  };

  const handleSubmit = async () => {
    if (!title.trim()) {
      toast.error("عنوان المشاركة مطلوب");
      return;
    }
    if (!content.trim()) {
      toast.error("محتوى المشاركة مطلوب");
      return;
    }
    if (!authorName.trim()) {
      toast.error("الاسم مطلوب");
      return;
    }
    if (turnstileConfigured && !turnstileToken) {
      toast.error("يرجى إكمال التحقق البشري");
      return;
    }

    setSubmitting(true);
    try {
      const { data } = await api.post("/community", {
        title: title.trim(),
        content: content.trim(),
        author_name: authorName.trim(),
        turnstileToken,
      });
      const postId = data.id as number | undefined;
      if (data.status === "pending") {
        toast.success("تم إرسال مشاركتك للمراجعة. سيتم نشرها بعد الموافقة عليها.");
        setDone(true);
      } else {
        toast.success("تم نشر مشاركتك بنجاح!");
        if (postId) {
          window.location.href = `/community/${postId}`;
          return;
        }
        setDone(true);
      }
    } catch (error: unknown) {
      const msg =
        (error as { response?: { data?: { error?: string } } })?.response?.data?.error ||
        "تعذر نشر المشاركة. حاول مرة أخرى لاحقاً";
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  if (done) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="glass flex flex-col items-center justify-center gap-4 rounded-2xl border border-border/50 p-12 text-center">
          <PenSquare className="size-10 text-gold" />
          <h1 className="text-xl font-bold text-foreground">تم إرسال مشاركتك بنجاح</h1>
          <Link
            href="/community"
            className="inline-flex items-center gap-2 rounded-lg bg-[#FBBF24] px-5 py-2.5 text-sm font-semibold text-black transition-colors hover:bg-[#F59E0B]"
          >
            <ArrowRight className="size-4" />
            العودة إلى المنتدى
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-8">
      <Link
        href="/community"
        className="flex w-fit items-center gap-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-gold"
      >
        <ArrowRight className="size-4" />
        العودة إلى المنتدى
      </Link>

      <h1 className="mt-6 text-2xl font-bold text-foreground">مشاركة جديدة</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        شارك معلوماتك وتجربتك مع مجتمع الذهب في مصر
      </p>

      <div className="mt-8 flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-medium text-muted-foreground">عنوان المشاركة *</label>
          <Input
            placeholder="عنوان واضح ومختصر لمشاركتك"
            value={title}
            onChange={(e) => setTitle(e.target.value.slice(0, POST_TITLE_MAX))}
            maxLength={POST_TITLE_MAX}
            className="h-9"
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-medium text-muted-foreground">الاسم *</label>
          <Input
            placeholder="اسمك التي يظهر للمستخدمين"
            value={authorName}
            onChange={(e) => setAuthorName(e.target.value.slice(0, AUTHOR_NAME_MAX))}
            maxLength={AUTHOR_NAME_MAX}
            className="h-9"
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <label className="text-xs font-medium text-muted-foreground">المحتوى *</label>
            <button
              type="button"
              onClick={() => setPreview(!preview)}
              className="inline-flex items-center gap-1 text-xs text-muted-foreground transition-colors hover:text-gold"
            >
              {preview ? <EyeOff className="size-3" /> : <Eye className="size-3" />}
              {preview ? "تعديل" : "معاينة"}
            </button>
          </div>

          {!preview && (
            <>
              <div className="flex flex-wrap items-center gap-0.5 rounded-t-lg border border-b-0 border-input bg-transparent px-1 py-1 dark:bg-input/30">
                <button
                  type="button"
                  onClick={() => wrap("**", "نص عريض")}
                  className={TOOLBAR_BTN}
                  title="نص عريض"
                >
                  <Bold className="size-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => wrap("*", "نص مائل")}
                  className={TOOLBAR_BTN}
                  title="نص مائل"
                >
                  <Italic className="size-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const el = textareaRef.current;
                    if (!el) return;
                    const sel = content.slice(el.selectionStart, el.selectionEnd);
                    insert(`## ${sel || "عنوان رئيسي"}`);
                  }}
                  className={TOOLBAR_BTN}
                  title="عنوان رئيسي"
                >
                  <Heading2 className="size-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => imageInputRef.current?.click()}
                  className={TOOLBAR_BTN}
                  title="إدراج صورة"
                >
                  <ImageUp className="size-3.5" />
                </button>
                <input
                  ref={imageInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/gif,image/webp"
                  className="hidden"
                  onChange={(e) => handleImageUpload(e.target.files?.[0])}
                />
              </div>
              <textarea
                ref={textareaRef}
                placeholder="اكتب محتوى مشاركتك هنا... يمكنك استخدام **نص عريض** و *نص مائل* و ## عنوان رئيسي"
                value={content}
                onChange={(e) => setContent(e.target.value)}
                rows={12}
                dir="auto"
                className="flex w-full resize-none rounded-b-lg border border-input bg-transparent px-3 py-2.5 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
              />
            </>
          )}

          {preview && (
            <div className="glass min-h-[300px] rounded-xl border border-border/40 p-5">
              <CommunityRichContent raw={content} />
              {!content && (
                <p className="text-sm text-muted-foreground/60">لم تكتب أي محتوى بعد</p>
              )}
            </div>
          )}
        </div>

        {turnstileConfigured && (
          <div className="flex justify-center">
            <TurnstileWidget onVerify={setTurnstileToken} onExpire={() => setTurnstileToken("")} language="ar" />
          </div>
        )}

        <div className="flex justify-end">
          <Button
            onClick={handleSubmit}
            disabled={submitting || !title.trim() || !content.trim() || !authorName.trim()}
            className="gap-1.5 bg-[#FBBF24] text-black hover:bg-[#F59E0B] font-semibold"
          >
            {submitting ? <Loader2 className="size-4 animate-spin" /> : <PenSquare className="size-4" />}
            نشر المشاركة
          </Button>
        </div>
      </div>
    </div>
  );
}