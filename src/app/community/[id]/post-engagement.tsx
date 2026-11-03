"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Eye,
  Heart,
  Loader2,
  MessageSquare,
  Reply,
  Send,
  Trash2,
  Pencil,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useLanguage } from "@/contexts/language-context";
import { useCurrentUser } from "@/hooks/use-user";
import { getVisitorKey } from "@/lib/analytics";

interface Engagement {
  views: number;
  likes: number;
  comments: number;
  replies: number;
  likedByViewer: boolean;
}

interface CommentItem {
  id: number;
  post_id: number;
  parent_id: number | null;
  content: string;
  created_at: string;
  author_name: string;
  author_id: number;
  replies: number;
}

function formatDate(value: string, lang: string): string {
  const d = new Date(value);
  if (isNaN(d.getTime())) return value;
  return d.toLocaleDateString(lang === "ar" ? "ar-EG" : "en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

/**
 * Likes, comments, replies and the real view counter for one post.
 *
 * Reading the thread and the counters never requires an account. Liking and
 * commenting do, and the controls say so with a sign-in link instead of failing
 * with an opaque error. Nothing here keeps its own counter: every number comes
 * back from the server after each write.
 */
export function PostEngagement({ postId }: { postId: number }) {
  const { lang } = useLanguage();
  const { data: user } = useCurrentUser();

  const [engagement, setEngagement] = useState<Engagement | null>(null);
  const [comments, setComments] = useState<CommentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState("");
  const [replyTo, setReplyTo] = useState<CommentItem | null>(null);
  const [editing, setEditing] = useState<CommentItem | null>(null);
  const [editDraft, setEditDraft] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const response = await fetch(`/api/community/${postId}/comments`, { cache: "no-store" });
      const data = await response.json().catch(() => ({}));
      if (response.ok) {
        setEngagement(data.engagement ?? null);
        setComments(Array.isArray(data.comments) ? data.comments : []);
      }
    } finally {
      setLoading(false);
    }
  }, [postId]);

  useEffect(() => {
    void load();
  }, [load]);

  // One recorded view per visitor per day. The server ignores repeats, so a
  // refresh loop cannot inflate the number.
  useEffect(() => {
    const visitorKey = getVisitorKey();
    if (!visitorKey) return;
    fetch(`/api/community/${postId}/view`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ visitorKey }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { views?: number } | null) => {
        if (data && typeof data.views === "number") {
          setEngagement((prev) => (prev ? { ...prev, views: data.views as number } : prev));
        }
      })
      .catch(() => undefined);
  }, [postId]);

  const requireAccount = () => {
    setError(
      lang === "ar"
        ? "سجّل الدخول للمتابعة"
        : "Sign in to continue"
    );
    return Boolean(user);
  };

  const toggleLike = async () => {
    if (!requireAccount() || busy) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/community/${postId}/like`, { method: "POST" });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(data.error ?? (lang === "ar" ? "تعذر الحفظ" : "Could not save"));
        return;
      }
      setEngagement((prev) =>
        prev ? { ...prev, likedByViewer: Boolean(data.liked), likes: Number(data.likes ?? 0) } : prev
      );
    } finally {
      setBusy(false);
    }
  };

  const submitComment = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!requireAccount() || busy) return;
    const content = draft.trim();
    if (content.length < 2) {
      setError(lang === "ar" ? "التعليق قصير جدًا" : "The comment is too short");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/community/${postId}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content, parentId: replyTo ? replyTo.id : null }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(data.error ?? (lang === "ar" ? "تعذر الحفظ" : "Could not save"));
        return;
      }
      setDraft("");
      setReplyTo(null);
      setEngagement(data.engagement ?? null);
      setComments(Array.isArray(data.comments) ? data.comments : []);
    } finally {
      setBusy(false);
    }
  };

  const saveEdit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!editing || busy) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/community/comments/${editing.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: editDraft }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(data.error ?? (lang === "ar" ? "تعذر الحفظ" : "Could not save"));
        return;
      }
      setEditing(null);
      setEngagement(data.engagement ?? null);
      setComments(Array.isArray(data.comments) ? data.comments : []);
    } finally {
      setBusy(false);
    }
  };

  const removeComment = async (commentId: number) => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/community/comments/${commentId}`, { method: "DELETE" });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(data.error ?? (lang === "ar" ? "تعذر الحذف" : "Could not delete"));
        return;
      }
      setEngagement(data.engagement ?? null);
      setComments(Array.isArray(data.comments) ? data.comments : []);
    } finally {
      setBusy(false);
    }
  };

  const topLevel = comments.filter((c) => c.parent_id === null);
  const repliesOf = (id: number) => comments.filter((c) => c.parent_id === id);

  const renderComment = (comment: CommentItem, isReply = false) => (
    <div
      key={comment.id}
      className={
        "rounded-xl border border-border bg-card p-4 " + (isReply ? "ms-4 border-s-2 border-s-gold/40" : "")
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span className="font-medium text-foreground">
          {comment.author_name || (lang === "ar" ? "عضو" : "Member")}
        </span>
        <span>{formatDate(comment.created_at, lang)}</span>
      </div>

      {editing?.id === comment.id ? (
        <form onSubmit={saveEdit} className="mt-3 flex flex-col gap-2">
          <Textarea
            value={editDraft}
            onChange={(e) => setEditDraft(e.target.value)}
            rows={3}
            required
          />
          <div className="flex gap-2">
            <Button type="submit" size="sm" disabled={busy} className="gap-1.5">
              {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Pencil className="size-3.5" />}
              {lang === "ar" ? "حفظ" : "Save"}
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(null)}>
              {lang === "ar" ? "إلغاء" : "Cancel"}
            </Button>
          </div>
        </form>
      ) : (
        <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-foreground">
          {comment.content}
        </p>
      )}

      {editing?.id !== comment.id && (
        <div className="mt-3 flex items-center gap-3">
          {user && comment.parent_id === null && (
            <button
              type="button"
              onClick={() => {
                setReplyTo(comment);
                setDraft(`@${comment.author_name} `);
              }}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground hover:text-[var(--apple-blue)]"
            >
              <Reply className="size-3" />
              {lang === "ar" ? "رد" : "Reply"}
            </button>
          )}
          {user && comment.author_id === user.id && (
            <button
              type="button"
              onClick={() => {
                setEditing(comment);
                setEditDraft(comment.content);
              }}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground hover:text-[var(--apple-blue)]"
            >
              <Pencil className="size-3" />
              {lang === "ar" ? "تعديل" : "Edit"}
            </button>
          )}
          {user && comment.author_id === user.id && (
            <button
              type="button"
              onClick={() => removeComment(comment.id)}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground hover:text-red-400"
            >
              <Trash2 className="size-3" />
              {lang === "ar" ? "حذف" : "Delete"}
            </button>
          )}
        </div>
      )}

      {repliesOf(comment.id).map((reply) => renderComment(reply, true))}
    </div>
  );

  return (
    <section className="mt-8 flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-4 text-sm text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <Eye className="size-4" />
          {engagement?.views ?? 0}
          <span>{lang === "ar" ? "مشاهدة" : "views"}</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <MessageSquare className="size-4" />
          {engagement?.comments ?? 0}
          <span>{lang === "ar" ? "تعليق" : "comments"}</span>
        </span>
        {user ? (
          <Button
            variant={engagement?.likedByViewer ? "default" : "outline"}
            size="sm"
            disabled={busy}
            onClick={toggleLike}
            className="gap-1.5"
          >
            <Heart className="size-4" />
            {engagement?.likes ?? 0}
          </Button>
        ) : (
          <span className="inline-flex items-center gap-1.5">
            <Heart className="size-4" />
            {engagement?.likes ?? 0}
          </span>
        )}
      </div>

      {!user && (
        <p className="rounded-xl border border-border bg-muted/30 px-4 py-3 text-sm text-muted-foreground">
          {lang === "ar"
            ? "يمكنك قراءة المنشور والتعليقات بدون تسجيل. للإعجاب أو التعليق، "
            : "You can read the post and the comments without an account. To like or comment, "}
          <Link href={`/login?next=/community/${postId}`} className="font-medium text-[var(--apple-blue)] hover:underline">
            {lang === "ar" ? "سجّل الدخول" : "sign in"}
          </Link>{" "}
          {lang === "ar" ? "أو" : "or"}{" "}
          <Link href={`/register?next=/community/${postId}`} className="font-medium text-[var(--apple-blue)] hover:underline">
            {lang === "ar" ? "أنشئ حسابًا" : "create an account"}
          </Link>
          .
        </p>
      )}

      {error && (
        <p role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-400">
          {error}
        </p>
      )}

      {user && (
        <form onSubmit={submitComment} className="flex flex-col gap-2">
          {replyTo && (
            <div className="flex items-center justify-between rounded-lg border border-[var(--apple-blue)]/30 bg-[var(--apple-paper-frost)] px-3 py-2 text-xs text-muted-foreground">
              <span>
                {lang === "ar" ? "الرد على" : "Replying to"} {replyTo.author_name}
              </span>
              <button type="button" onClick={() => setReplyTo(null)} aria-label="cancel reply">
                <X className="size-3.5" />
              </button>
            </div>
          )}
          <Textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            rows={3}
            placeholder={
              lang === "ar" ? "اكتب تعليقك هنا…" : "Write your comment…"
            }
          />
          <Button type="submit" disabled={busy} className="w-fit gap-2">
            {busy ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Send className="size-4" />
            )}
            {lang === "ar" ? "نشر التعليق" : "Post comment"}
          </Button>
        </form>
      )}

      <div className="flex flex-col gap-3">
        {loading ? (
          <div className="flex justify-center py-6">
            <Loader2 className="size-5 animate-spin text-[var(--apple-blue)]" />
          </div>
        ) : topLevel.length === 0 ? (
          <p className="rounded-xl border border-border bg-card px-4 py-6 text-center text-sm text-muted-foreground">
            {lang === "ar" ? "لا توجد تعليقات بعد" : "No comments yet"}
          </p>
        ) : (
          topLevel.map((comment) => renderComment(comment))
        )}
      </div>
    </section>
  );
}