"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Eye,
  Heart,
  Loader2,
  LogOut,
  MessageSquare,
  Reply,
  Settings2,
  FileText,
  LayoutDashboard,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useLanguage } from "@/contexts/language-context";
import { useAccountDashboard, useCurrentUser, useLogout } from "@/hooks/use-user";

const STATUS_LABELS: Record<string, { ar: string; en: string; className: string }> = {
  approved: { ar: "منشور", en: "Published", className: "text-emerald-400 border-emerald-500/30" },
  pending: { ar: "قيد المراجعة", en: "In review", className: "text-amber-400 border-amber-500/30" },
  hidden: { ar: "مخفي", en: "Hidden", className: "text-muted-foreground border-border" },
  deleted: { ar: "محذوف", en: "Deleted", className: "text-red-400 border-red-500/30" },
};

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
 * The member's own dashboard.
 *
 * Every figure comes from `/api/account/dashboard`, which counts real rows in
 * `community_posts`, `post_views`, `post_likes` and `post_comments`. An account
 * with no activity shows zeros and an explicit "no data yet" state.
 */
export default function AccountDashboardPage() {
  const router = useRouter();
  const { lang } = useLanguage();
  const { data: user, isLoading: userLoading } = useCurrentUser();
  const dashboard = useAccountDashboard(Boolean(user));
  const logout = useLogout();

  if (userLoading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <Loader2 className="size-6 animate-spin text-gold" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="mx-auto flex min-h-[70vh] max-w-md flex-col items-center justify-center gap-4 px-4 text-center">
        <LayoutDashboard className="size-10 text-muted-foreground/40" />
        <p className="text-lg font-semibold text-foreground">
          {lang === "ar" ? "سجّل الدخول لعرض حسابك" : "Sign in to see your account"}
        </p>
        <p className="text-sm text-muted-foreground">
          {lang === "ar"
            ? "يمكنك تصفح الموقع بالكامل بدون حساب — الدخول يعرض مشاركاتك فقط."
            : "You can browse the whole site without an account — signing in only shows your own activity."}
        </p>
        <div className="flex gap-2">
          <Button render={<Link href="/login?next=/account" />}>
            {lang === "ar" ? "تسجيل الدخول" : "Sign in"}
          </Button>
          <Button variant="outline" render={<Link href="/register" />}>
            {lang === "ar" ? "إنشاء حساب" : "Create account"}
          </Button>
        </div>
      </div>
    );
  }

  const totals = dashboard.data?.totals;
  const articles = dashboard.data?.articles ?? [];
  const comments = dashboard.data?.comments ?? [];
  const received = dashboard.data?.receivedComments ?? [];
  const cards = [
    { label: lang === "ar" ? "مشاهدات" : "Views", value: totals?.views ?? 0, icon: Eye },
    { label: lang === "ar" ? "إعجابات" : "Likes", value: totals?.likes ?? 0, icon: Heart },
    {
      label: lang === "ar" ? "تعليقات على مقالاتك" : "Comments received",
      value: totals?.receivedComments ?? 0,
      icon: MessageSquare,
    },
    {
      label: lang === "ar" ? "ردود على مقالاتك" : "Replies received",
      value: totals?.receivedReplies ?? 0,
      icon: Reply,
    },
  ];

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground">
            {lang === "ar" ? `مرحبًا ${user.name}` : `Hello ${user.name}`}
          </h1>
          <p className="text-sm text-muted-foreground" dir="ltr">
            {user.email}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {lang === "ar" ? "عضو منذ" : "Member since"}{" "}
            {formatDate(user.created_at, lang)}
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5"
            render={<Link href="/account/profile" />}
          >
            <Settings2 className="size-4" />
            {lang === "ar" ? "تعديل البيانات" : "Edit profile"}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="gap-1.5"
            disabled={logout.isPending}
            onClick={() =>
              logout.mutate(undefined, {
                onSuccess: () => {
                  dashboard.refetch().catch(() => undefined);
                  router.replace("/");
                },
              })
            }
          >
            <LogOut className="size-4" />
            {lang === "ar" ? "تسجيل الخروج" : "Sign out"}
          </Button>
        </div>
      </div>

      {dashboard.isLoading && (
        <div className="mt-8 flex justify-center">
          <Loader2 className="size-5 animate-spin text-gold" />
        </div>
      )}

      {totals && (
        <div className="mt-6 grid gap-3 sm:grid-cols-4">
          {cards.map((card) => {
            const Icon = card.icon;
            return (
              <Card key={card.label} className="border-border/50 bg-card/50 backdrop-blur-sm">
                <CardContent className="flex items-center gap-3 p-4">
                  <div className="flex size-9 items-center justify-center rounded-lg bg-gold/10">
                    <Icon className="size-4 text-gold" />
                  </div>
                  <div>
                    <p className="text-xl font-bold text-foreground">{card.value}</p>
                    <p className="text-xs text-muted-foreground">{card.label}</p>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <section className="mt-8">
        <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-muted-foreground">
          <FileText className="size-4" />
          {lang === "ar" ? "مشاركاتي" : "My articles"}
          <span className="text-xs text-muted-foreground/70">
            ({totals?.articles ?? 0})
          </span>
        </h2>

        {articles.length === 0 ? (
          <Card className="border-border/50 bg-card/40">
            <CardContent className="p-8 text-center text-sm text-muted-foreground">
              {lang === "ar"
                ? "لا توجد بيانات بعد — لم تنشر أي مشاركة من حسابك."
                : "No data yet — you have not published a post from this account."}
              <div className="mt-3">
                <Button variant="outline" size="sm" render={<Link href="/community/new" />}>
                  {lang === "ar" ? "اكتب مشاركة" : "Write a post"}
                </Button>
              </div>
            </CardContent>
          </Card>
        ) : (
          <div className="flex flex-col gap-3">
            {articles.map((article) => {
              const status = STATUS_LABELS[article.status] ?? STATUS_LABELS.hidden;
              return (
                <Card key={article.id} className="border-border/50 bg-card/50 backdrop-blur-sm">
                  <CardContent className="p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <Link
                          href={`/community/${article.id}`}
                          className="text-sm font-semibold text-foreground hover:text-gold"
                        >
                          {article.title}
                        </Link>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                          <span className={`rounded-full border px-2 py-0.5 ${status.className}`}>
                            {lang === "ar" ? status.ar : status.en}
                          </span>
                          <span>
                            {lang === "ar" ? "نُشر" : "Published"} {formatDate(article.created_at, lang)}
                          </span>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                        <span className="inline-flex items-center gap-1">
                          <Eye className="size-3.5" />
                          {article.views}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Heart className="size-3.5" />
                          {article.likes}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <MessageSquare className="size-3.5" />
                          {article.comments}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Reply className="size-3.5" />
                          {article.replies}
                        </span>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </section>

      <section className="mt-8">
        <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-muted-foreground">
          <MessageSquare className="size-4" />
          {lang === "ar" ? "تعليقات على مقالاتك" : "Comments on my articles"}
          <span className="text-xs text-muted-foreground/70">({received.length})</span>
        </h2>

        {received.length === 0 ? (
          <Card className="border-border/50 bg-card/40">
            <CardContent className="p-8 text-center text-sm text-muted-foreground">
              {lang === "ar"
                ? "لا توجد تعليقات على مقالاتك بعد."
                : "Nobody has commented on your articles yet."}
            </CardContent>
          </Card>
        ) : (
          <div className="flex flex-col gap-3">
            {received.map((comment) => (
              <Card key={comment.id} className="border-border/50 bg-card/50 backdrop-blur-sm">
                <CardContent className="p-4">
                  <div className="flex items-center justify-between gap-3 text-[11px] text-muted-foreground">
                    <Link
                      href={`/community/${comment.post_id}`}
                      className="truncate font-medium text-foreground hover:text-gold"
                    >
                      {comment.post_title || `#${comment.post_id}`}
                    </Link>
                    <span className="shrink-0">{formatDate(comment.created_at, lang)}</span>
                  </div>
                  <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-foreground">
                    {comment.content}
                  </p>
                  <p className="mt-2 text-[11px] text-muted-foreground">
                    {comment.author_name || (lang === "ar" ? "عضو" : "Member")}
                    {comment.is_reply
                      ? ` · ${lang === "ar" ? "رد" : "reply"}`
                      : ` · ${lang === "ar" ? "تعليق" : "comment"}`}
                  </p>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </section>

      <section className="mt-8">
        <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-muted-foreground">
          <MessageSquare className="size-4" />
          {lang === "ar" ? "تعليقاتي" : "My comments"}
          <span className="text-xs text-muted-foreground/70">
            ({totals?.comments ?? 0} {lang === "ar" ? "·" : "·"} {totals?.replies ?? 0}{" "}
            {lang === "ar" ? "رد" : "replies"})
          </span>
        </h2>

        {comments.length === 0 ? (
          <Card className="border-border/50 bg-card/40">
            <CardContent className="p-8 text-center text-sm text-muted-foreground">
              {lang === "ar"
                ? "لا توجد بيانات بعد — لم تكتب أي تعليق."
                : "No data yet — you have not written a comment."}
            </CardContent>
          </Card>
        ) : (
          <div className="flex flex-col gap-3">
            {comments.map((comment) => (
              <Card key={comment.id} className="border-border/50 bg-card/50 backdrop-blur-sm">
                <CardContent className="p-4">
                  <div className="flex items-center justify-between gap-3 text-[11px] text-muted-foreground">
                    <Link
                      href={`/community/${comment.post_id}`}
                      className="truncate font-medium text-foreground hover:text-gold"
                    >
                      {comment.post_title || `#${comment.post_id}`}
                    </Link>
                    <span className="shrink-0">{formatDate(comment.created_at, lang)}</span>
                  </div>
                  <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-foreground">
                    {comment.content}
                  </p>
                  <div className="mt-2 flex items-center gap-2 text-[11px] text-muted-foreground">
                    {comment.parent_id !== null && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-border px-2 py-0.5">
                        <Reply className="size-3" />
                        {lang === "ar" ? "رد" : "Reply"}
                      </span>
                    )}
                    {comment.reply_count > 0 && (
                      <span>
                        {lang === "ar" ? "ردود على تعليقك" : "replies to your comment"}: {comment.reply_count}
                      </span>
                    )}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}