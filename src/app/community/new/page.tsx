"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Bold,
  Italic,
  Underline,
  Strikethrough,
  Heading2,
  List,
  ListOrdered,
  Quote,
  Link2,
  Undo2,
  Redo2,
  ImageUp,
  Eye,
  EyeOff,
  Loader2,
  PenSquare,
  Activity,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { TurnstileWidget } from "@/components/turnstile/TurnstileWidget";
import { CommunityRichContent } from "@/components/community/CommunityRichContent";
import { useLanguage } from "@/contexts/language-context";
import { fileToDataUrl } from "@/lib/image-utils";
import { sanitizeUrl } from "@/lib/news-content";
import { POST_TITLE_MAX, AUTHOR_NAME_MAX, POST_CONTENT_MAX } from "@/lib/community";
import api from "@/lib/api";
import toast from "react-hot-toast";
import { navigateToPublicHref } from "@/lib/url-obfuscation-client";

const IMAGE_MAX_SIZE = 1_000_000;
const CHARACTERS_PER_WORD_AR = 3.2;
const DRAFT_KEY = "gold:community:draft:v1";
const AUTOSAVE_DEBOUNCE_MS = 900;
const HISTORY_LIMIT = 50;
const TOOLBAR_BTN =
  "flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-[var(--apple-blue)] focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50";
const TOOLBAR_SEPARATOR = "mx-0.5 my-1 h-5 w-px bg-border";

interface DraftState {
  title: string;
  authorName: string;
  content: string;
  savedAt: number;
}

function loadDraft(): DraftState | null {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as DraftState;
    if (typeof parsed?.title !== "string" || typeof parsed?.content !== "string") return null;
    return {
      title: parsed.title,
      authorName: typeof parsed.authorName === "string" ? parsed.authorName : "",
      content: parsed.content,
      savedAt: parsed.savedAt || Date.now(),
    };
  } catch {
    return null;
  }
}

function saveDraft(draft: DraftState) {
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
  } catch {
    // Storage full or unavailable — autosave fails silently.
  }
}

export default function NewCommunityPostPage() {
  // The draft is restored from localStorage during the first client render.
  // The server has no localStorage, so it renders empty inputs and the
  // affected inputs opt out of hydration warnings.
  const router = useRouter();
  const { lang, t } = useLanguage();
  const [restoredDraft] = useState(loadDraft);
  const [title, setTitle] = useState(restoredDraft?.title ?? "");
  const [authorName, setAuthorName] = useState(restoredDraft?.authorName ?? "");
  const [content, setContent] = useState(restoredDraft?.content ?? "");
  const [savedAt, setSavedAt] = useState<number | null>(restoredDraft?.savedAt ?? null);
  const [turnstileToken, setTurnstileToken] = useState("");
  const [preview, setPreview] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [pendingDraft, setPendingDraft] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const draftTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const historyRef = useRef<string[]>([]);
  const redoRef = useRef<string[]>([]);
  const skipHistoryRef = useRef(false);
  const turnstileConfigured = Boolean(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY);

  // `historyRef` / `redoRef` are refs because undo/redo must read the latest
  // stack synchronously inside event handlers. Whether a button is disabled is
  // derived state, so it is mirrored into real state to drive rendering.
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);

  const syncHistoryButtons = useCallback(() => {
    setCanUndo(historyRef.current.length > 0);
    setCanRedo(redoRef.current.length > 0);
  }, []);

  const pushHistory = useCallback(() => {
    if (skipHistoryRef.current) {
      skipHistoryRef.current = false;
      syncHistoryButtons();
      return;
    }
    historyRef.current.push(content);
    if (historyRef.current.length > HISTORY_LIMIT) historyRef.current.shift();
    redoRef.current = [];
    syncHistoryButtons();
  }, [content, syncHistoryButtons]);

  useEffect(() => {
    if (draftTimerRef.current) clearTimeout(draftTimerRef.current);
    draftTimerRef.current = setTimeout(() => {
      if (done) return;
      setPendingDraft(true);
      const draft: DraftState = {
        title,
        authorName,
        content,
        savedAt: Date.now(),
      };
      saveDraft(draft);
      setPendingDraft(false);
      setSavedAt(draft.savedAt);
    }, AUTOSAVE_DEBOUNCE_MS);

    return () => {
      if (draftTimerRef.current) clearTimeout(draftTimerRef.current);
    };
  }, [title, authorName, content, done]);

  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      const untouched =
        !title.trim() && !authorName.trim() && !content.trim() && !historyRef.current.length;
      if (untouched) return;
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [title, authorName, content]);

  const insert = (text: string) => {
    const el = textareaRef.current;
    if (!el) return;
    pushHistory();
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const next = content.slice(0, start) + text + content.slice(end);
    setContent(next);
    requestAnimationFrame(() => {
      el.focus();
      const cursor = start + text.length;
      el.setSelectionRange(cursor, cursor);
    });
  };

  const wrapSelection = (token: string, placeholder: string, opts?: { cursorPlaceholder?: boolean }) => {
    const el = textareaRef.current;
    if (!el) return;
    pushHistory();
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const selected = content.slice(start, end) || placeholder;
    const wrapped = `${token}${selected}${token}`;
    const next = content.slice(0, start) + wrapped + content.slice(end);
    setContent(next);
    requestAnimationFrame(() => {
      el.focus();
      if (opts?.cursorPlaceholder) {
        const cursorStart = start + token.length + (content.slice(start, end) ? selected.length : 0);
        el.setSelectionRange(start + token.length, cursorStart);
      } else {
        const cursor = start + token.length + selected.length + token.length;
        el.setSelectionRange(cursor, cursor);
      }
    });
  };

  const insertLinePrefix = (prefix: string) => {
    const el = textareaRef.current;
    if (!el) return;
    pushHistory();
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const lineStart = content.lastIndexOf("\n", start - 1) + 1;
    const lineEnd = content.indexOf("\n", end);
    const line = content.slice(lineStart, lineEnd === -1 ? undefined : lineEnd);
    const out = `${content.slice(0, lineStart)}${prefix}${line}${content.slice(lineEnd === -1 ? content.length : lineEnd)}`;
    setContent(out);
    requestAnimationFrame(() => {
      el.focus();
      const cursor = lineStart + prefix.length + line.length;
      el.setSelectionRange(cursor, cursor);
    });
  };

  const insertLink = () => {
    const el = textareaRef.current;
    if (!el) return;
    const selected = content.slice(el.selectionStart, el.selectionEnd).trim();
    const url = window.prompt(t("community.linkPrompt"), selected.startsWith("http") ? selected : "");
    if (!url) return;
    const safe = sanitizeUrl(url);
    if (!safe) {
      toast.error(t("community.invalidLink"));
      return;
    }
    const label = selected || t("community.linkLabel");
    wrapSelection("", "", { cursorPlaceholder: true });
    insert(`[${label}](${safe})`);
  };

  const undo = () => {
    if (!historyRef.current.length) return;
    skipHistoryRef.current = true;
    const previous = historyRef.current.pop() as string;
    redoRef.current.push(content);
    setContent(previous);
    syncHistoryButtons();
    requestAnimationFrame(() => {
      textareaRef.current?.focus();
      const el = textareaRef.current;
      if (el) el.setSelectionRange(el.value.length, el.value.length);
    });
  };

  const redo = () => {
    if (!redoRef.current.length) return;
    skipHistoryRef.current = true;
    const next = redoRef.current.pop() as string;
    historyRef.current.push(content);
    setContent(next);
    syncHistoryButtons();
    requestAnimationFrame(() => {
      textareaRef.current?.focus();
      const el = textareaRef.current;
      if (el) el.setSelectionRange(el.value.length, el.value.length);
    });
  };

  const handleEditorKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (!(e.ctrlKey || e.metaKey)) return;
    const k = e.key.toLowerCase();
    if (k === "b" || k === "u" || k === "i") e.preventDefault();
    if (k === "z") {
      e.preventDefault();
      if (e.shiftKey) redo();
      else undo();
    }
    if (k === "y") {
      e.preventDefault();
      redo();
    }
    if (k === "k") {
      e.preventDefault();
      insertLink();
    }
  };

  const handleContentChange = (next: string) => {
    pushHistory();
    setContent(next.slice(0, POST_CONTENT_MAX));
  };

  const handleImageUpload = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > IMAGE_MAX_SIZE) {
      toast.error(t("community.imageTooLarge"));
      return;
    }
    try {
      const url = await fileToDataUrl(file, 1200);
      if (url.length > IMAGE_MAX_SIZE) {
        toast.error(t("community.imageTooLargeProcessed"));
        return;
      }
      insert(`![image](${url})`);
    } catch {
      toast.error(t("community.imageProcessFailed"));
    }
  };

  const handleSubmit = async () => {
    if (!title.trim()) {
      toast.error(t("community.titleRequired"));
      return;
    }
    if (!content.trim()) {
      toast.error(t("community.contentRequired"));
      return;
    }
    if (!authorName.trim()) {
      toast.error(t("community.nameRequired"));
      return;
    }
    if (turnstileConfigured && !turnstileToken) {
      toast.error(t("community.turnstileRequired"));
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
        toast.success(t("community.postedPending"));
        setDone(true);
      } else {
        toast.success(t("community.postedPublished"));
        if (postId) {
          void navigateToPublicHref(router, `/community/${postId}`);
          return;
        }
        setDone(true);
      }
      try {
        localStorage.removeItem(DRAFT_KEY);
      } catch {
        // ignore
      }
      historyRef.current = [];
      redoRef.current = [];
      syncHistoryButtons();
    } catch (error: unknown) {
      const msg =
        (error as { response?: { data?: { error?: string } } })?.response?.data?.error ||
        t("community.submitError");
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const wordCount = content.trim()
    ? Math.max(1, Math.round(content.trim().split(/\s+/).filter(Boolean).length * CHARACTERS_PER_WORD_AR))
    : 0;
  const charCount = content.length;
  const numberLocale = lang === "ar" ? "ar-EG" : "en-US";
  const fill = (key: string, values: Record<string, string | number>) =>
    Object.entries(values).reduce(
      (text, [name, value]) => text.replace(`{${name}}`, String(value)),
      t(key)
    );

  if (done) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="bg-card flex flex-col items-center justify-center gap-4 rounded-2xl border border-border p-12 text-center">
          <PenSquare className="size-10 text-[var(--apple-blue)]" />
          <h1 className="text-[21px] leading-snug font-semibold tracking-[-0.02em] text-foreground">{t("community.successTitle")}</h1>
          <Link
            href="/community"
            className="inline-flex items-center gap-2 rounded-full bg-[var(--apple-pricing-blue)] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[color-mix(in_srgb,var(--apple-pricing-blue)_88%,black)]"
          >
            <ArrowRight className="size-4" />
            {t("community.backToForum")}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 lg:px-8">
      <Link
        href="/community"
        className="flex w-fit items-center gap-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-[var(--apple-blue)]"
      >
        <ArrowRight className="size-4" />
        {t("community.backToForum")}
      </Link>

      <h1 className="mt-6 text-[28px] leading-[1.1] font-semibold tracking-[-0.02em] text-foreground">{t("community.newPost")}</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        {t("community.newSubtitle")}
      </p>

      <div className="mt-8 flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-medium text-muted-foreground">{t("community.fieldTitle")} *</label>
          <Input
            placeholder={t("community.titlePlaceholder")}
            value={title}
            onChange={(e) => setTitle(e.target.value.slice(0, POST_TITLE_MAX))}
            maxLength={POST_TITLE_MAX}
            className="h-9"
            suppressHydrationWarning
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-medium text-muted-foreground">{t("community.fieldName")} *</label>
          <Input
            placeholder={t("community.namePlaceholder")}
            value={authorName}
            onChange={(e) => setAuthorName(e.target.value.slice(0, AUTHOR_NAME_MAX))}
            maxLength={AUTHOR_NAME_MAX}
            className="h-9"
            suppressHydrationWarning
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <label className="text-xs font-medium text-muted-foreground">{t("community.fieldContent")} *</label>
            <div className="flex items-center gap-2">
              <span
                className="inline-flex items-center gap-1 text-[11px] text-muted-foreground/70"
                aria-live="polite"
              >
                {pendingDraft ? (
                  <>
                    <Loader2 className="size-3 animate-spin" />
                    {t("community.savingDraft")}
                  </>
                ) : savedAt ? (
                  <>
                    <Activity className="size-3 text-[var(--apple-blue)]" />
                    {t("community.draftSaved")}
                  </>
                ) : null}
              </span>
              <button
                type="button"
                onClick={() => setPreview(!preview)}
                className="inline-flex items-center gap-1 text-xs text-muted-foreground transition-colors hover:text-[var(--apple-blue)]"
              >
                {preview ? <EyeOff className="size-3" /> : <Eye className="size-3" />}
                {preview ? t("community.edit") : t("community.preview")}
              </button>
            </div>
          </div>

          {!preview && (
            <>
              <div className="flex flex-wrap items-center gap-1 rounded-t-lg border border-b-0 border-input bg-transparent px-2 py-1 dark:bg-input/30">
                <button type="button" onClick={() => undo()} disabled={!canUndo} className={TOOLBAR_BTN} title={t("community.toolbar.undo")}>
                  <Undo2 className="size-3.5" />
                </button>
                <button type="button" onClick={() => redo()} disabled={!canRedo} className={TOOLBAR_BTN} title={t("community.toolbar.redo")}>
                  <Redo2 className="size-3.5" />
                </button>
                <span className={TOOLBAR_SEPARATOR} />
                <button type="button" onClick={() => wrapSelection("**", t("community.toolbar.boldPlaceholder"))} className={TOOLBAR_BTN} title={t("community.toolbar.bold")}>
                  <Bold className="size-3.5" />
                </button>
                <button type="button" onClick={() => wrapSelection("*", t("community.toolbar.italicPlaceholder"))} className={TOOLBAR_BTN} title={t("community.toolbar.italic")}>
                  <Italic className="size-3.5" />
                </button>
                <button type="button" onClick={() => wrapSelection("__", t("community.toolbar.underlinePlaceholder"))} className={TOOLBAR_BTN} title={t("community.toolbar.underline")}>
                  <Underline className="size-3.5" />
                </button>
                <button type="button" onClick={() => wrapSelection("~~", t("community.toolbar.strikethroughPlaceholder"))} className={TOOLBAR_BTN} title={t("community.toolbar.strikethrough")}>
                  <Strikethrough className="size-3.5" />
                </button>
                <span className={TOOLBAR_SEPARATOR} />
                <button type="button" onClick={() => wrapSelection("## ", t("community.toolbar.headingPlaceholder"))} className={TOOLBAR_BTN} title={t("community.toolbar.heading")}>
                  <Heading2 className="size-3.5" />
                </button>
                <button type="button" onClick={() => insertLinePrefix("- ")} className={TOOLBAR_BTN} title={t("community.toolbar.bulletList")}>
                  <List className="size-3.5" />
                </button>
                <button type="button" onClick={() => insertLinePrefix("1. ")} className={TOOLBAR_BTN} title={t("community.toolbar.numberedList")}>
                  <ListOrdered className="size-3.5" />
                </button>
                <button type="button" onClick={() => insertLinePrefix("> ")} className={TOOLBAR_BTN} title={t("community.toolbar.quote")}>
                  <Quote className="size-3.5" />
                </button>
                <button type="button" onClick={insertLink} className={TOOLBAR_BTN} title={t("community.toolbar.insertLink")}>
                  <Link2 className="size-3.5" />
                </button>
                <span className={TOOLBAR_SEPARATOR} />
                <button type="button" onClick={() => imageInputRef.current?.click()} className={TOOLBAR_BTN} title={t("community.toolbar.insertImage")}>
                  <ImageUp className="size-3.5" />
                </button>
              </div>
              <textarea
                ref={textareaRef}
                placeholder={t("community.editorPlaceholder")}
                value={content}
                onChange={(e) => handleContentChange(e.target.value)}
                onKeyDown={handleEditorKeyDown}
                rows={12}
                dir="auto"
                suppressHydrationWarning
                className="flex w-full resize-none rounded-b-lg border border-input bg-transparent px-3 py-2.5 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/25"
              />
              <div className="mt-1 flex items-center justify-between text-[11px] text-muted-foreground/70">
                <span>
                  {fill("community.charsWords", {
                    chars: charCount.toLocaleString(numberLocale),
                    words: wordCount.toLocaleString(numberLocale),
                  })}
                </span>
                <span className={charCount >= POST_CONTENT_MAX - 200 ? "text-[var(--apple-blue)]" : ""}>
                  {fill("community.maxChars", {
                    max: POST_CONTENT_MAX.toLocaleString(numberLocale),
                  })}
                </span>
              </div>
              <input
                ref={imageInputRef}
                type="file"
                accept="image/jpeg,image/png,image/gif,image/webp"
                className="hidden"
                onChange={(e) => handleImageUpload(e.target.files?.[0])}
              />
            </>
          )}

          {preview && (
            <div className="bg-card min-h-[300px] rounded-lg rounded-t-none border border-t-0 border-border p-5">
              <CommunityRichContent raw={content} />
              {!content && (
                <p className="text-sm text-muted-foreground/60">{t("community.emptyPreview")}</p>
              )}
            </div>
          )}
        </div>

        {turnstileConfigured && (
          <div className="flex justify-center">
            <TurnstileWidget onVerify={setTurnstileToken} onExpire={() => setTurnstileToken("")} language={lang} />
          </div>
        )}

        <div className="flex justify-end">
          <Button
            onClick={handleSubmit}
            disabled={submitting || !title.trim() || !content.trim() || !authorName.trim()}
            className="gap-1.5 bg-[var(--apple-pricing-blue)] text-white hover:bg-[color-mix(in_srgb,var(--apple-pricing-blue)_88%,black)] font-medium"
          >
            {submitting ? <Loader2 className="size-4 animate-spin" /> : <PenSquare className="size-4" />}
            {t("community.publish")}
          </Button>
        </div>
      </div>
    </div>
  );
}
