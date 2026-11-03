"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Bell,
  CalendarDays,
  Calculator,
  Eye,
  Heart,
  Loader2,
  Lock,
  LogOut,
  MessageSquare,
  Pencil,
  Reply,
  ShieldCheck,
  UserRound,
  Wallet,
  FileText,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { SectionHeading } from "@/components/ui/section-heading";
import { ProfileAvatar } from "@/components/account/ProfileAvatar";
import { BrandLogo } from "@/components/layout/BrandLogo";
import { SavedItemsPanel } from "@/components/account/SavedItemsPanel";
import { useLanguage } from "@/contexts/language-context";
import { useAccountDashboard, useCurrentUser, useLogout } from "@/hooks/use-user";
import { cn } from "@/lib/utils";

const STATUS_LABELS: Record<string, { ar: string; en: string; className: string }> = {
  approved: { ar: "منشور", en: "Published", className: "text-emerald-400 border-emerald-500/30" },
  pending: { ar: "قيد المراجعة", en: "In review", className: "text-amber-400 border-amber-500/30" },
  hidden: { ar: "مخفي", en: "Hidden", className: "text-muted-foreground border-border" },
  deleted: { ar: "محذوف", en: "Deleted", className: "text-red-400 border-red-500/30" },
};

const ACCOUNT_STATUS_LABELS: Record<string, { ar: string; en: string; className: string }> = {
  active: { ar: "نشط", en: "Active", className: "text-emerald-400 border-emerald-500/30" },
  suspended: { ar: "موقوف", en: "Suspended", className: "text-amber-400 border-amber-500/30" },
  disabled: { ar: "معطّل", en: "Disabled", className: "text-red-400 border-red-500/30" },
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
 * The member's own profile and activity overview.
 *
 * Every figure comes from `/api/account/dashboard`, which counts real rows in
 * `community_posts`, `post_views`, `post_likes` and `post_comments`. An account
 * with no activity shows zeros and an explicit "no data yet" state — nothing on
 * this page is invented.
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
        <Loader2 className="size-6 animate-spin text-[var(--apple-blue)]" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="mx-auto flex min-h-[70vh] max-w-md flex-col items-center justify-center gap-4 px-4 text-center">
        <BrandLogo className="h-14 p-2" priority />
        <h1 className="text-[28px] leading-[1.1] font-semibold tracking-[-0.02em] text-foreground">
          {lang === "ar" ? "سجّل الدخول لعرض حسابك" : "Sign in to see your account"}
        </h1>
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
  const likedPosts = dashboard.data?.likedPosts ?? [];

  const accountStatus = ACCOUNT_STATUS_LABELS[user.status ?? "active"] ?? ACCOUNT_STATUS_LABELS.active;

  const cards = [
    { label: lang === "ar" ? "مشاهدات" : "Views", value: totals?.views ?? 0, icon: Eye },
    { label: lang === "ar" ? "إعجابات" : "Likes received", value: totals?.likes ?? 0, icon: Heart },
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
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 lg:px-8">
      {/* Profile header */}
      <Card className="surface-premium overflow-hidden">
        <CardContent className="p-6 sm:p-8">
          <div className="flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex items-center gap-4">
              <ProfileAvatar name={user.name} src={user.avatar_url} className="size-16 text-2xl" />
              <div className="min-w-0">
                <h1 className="truncate text-[28px] leading-[1.1] font-semibold tracking-[-0.02em] text-foreground">{user.name}</h1>
                <p className="mt-1 flex items-center gap-1.5 text-sm text-muted-foreground" dir="ltr">
                  <Lock className="size-3.5 shrink-0" />
                  <span className="truncate">{user.email}</span>
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {lang === "ar" ? "بريدك ظاهر لك فقط." : "Your email is visible only to you."}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                className="gap-1.5"
                render={<Link href="/account/profile" />}
              >
                <Pencil className="size-4" />
                {lang === "ar" ? "تعديل الملف" : "Edit profile"}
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
                {logout.isPending ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <LogOut className="size-4" />
                )}
                {lang === "ar" ? "تسجيل الخروج" : "Sign out"}
              </Button>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-border pt-4 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <CalendarDays className="size-3.5" />
              {lang === "ar" ? "عضو منذ" : "Member since"} {formatDate(user.created_at, lang)}
            </span>
            <span className={cn("inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5", accountStatus.className)}>
              <ShieldCheck className="size-3.5" />
              {lang === "ar" ? accountStatus.ar : accountStatus.en}
            </span>
          </div>
        </CardContent>
      </Card>

      {/* Stats */}
      {dashboard.isLoading ? (
        <div className="mt-8 flex justify-center">
          <Loader2 className="size-5 animate-spin text-[var(--apple-blue)]" />
        </div>
      ) : (
        <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {cards.map((card) => {
            const Icon = card.icon;
            return (
              <Card key={card.label} className="border-border bg-card backdrop-blur-sm">
                <CardContent className="flex items-center gap-3 p-4">
                  <div className="flex size-9 items-center justify-center rounded-full bg-secondary">
                    <Icon className="size-4 text-[var(--apple-blue)]" />
                  </div>
                  <div>
                    <p className="text-[21px] leading-snug font-semibold tracking-[-0.02em] text-foreground">{card.value}</p>
                    <p className="text-xs text-muted-foreground">{card.label}</p>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Shortcuts */}
      <section className="mt-8" aria-labelledby="account-shortcuts">
        <h2 id="account-shortcuts" className="text-[17px] leading-snug font-semibold tracking-[-0.02em] text-foreground">
          {lang === "ar" ? "اختصارات سريعة" : "Quick shortcuts"}
        </h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { href: "/portfolio", icon: Wallet, ar: "محفظتي", en: "My wallet" },
            { href: "/calculators", icon: Calculator, ar: "الحاسبات", en: "Calculators" },
            { href: "/account/notifications", icon: Bell, ar: "الإشعارات", en: "Notifications" },
            { href: "/account/profile", icon: UserRound, ar: "الملف والإعدادات", en: "Profile & settings" },
          ].map((shortcut) => {
            const Icon = shortcut.icon;
            return (
              <Link
                key={shortcut.href}
                href={shortcut.href}
                className="group flex items-center gap-3 rounded-xl border border-border bg-card p-4 transition-colors hover:border-[var(--apple-blue)]/40 hover:bg-card"
              >
                <span className="flex size-9 items-center justify-center rounded-full bg-secondary text-[var(--apple-blue)]">
                  <Icon className="size-4" />
                </span>
                <span className="text-sm font-medium text-foreground group-hover:text-[var(--apple-blue)]">
                  {lang === "ar" ? shortcut.ar : shortcut.en}
                </span>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Favourites & pins */}
      <div className="mt-8">
        <SavedItemsPanel />
      </div>

      {/* My articles */}
      <section className="mt-8">
        <SectionHeading
          icon={FileText}
          title={
            <span className="flex items-center gap-2">
              {lang === "ar" ? "مقالاتي المنشورة" : "My published articles"}
              <span className="text-xs font-normal text-muted-foreground/70">
                ({totals?.articles ?? 0})
              </span>
            </span>
          }
        />

        <div className="mt-3">
          {articles.length === 0 ? (
            <EmptyState
              text={
                lang === "ar"
                  ? "لا توجد بيانات بعد — لم تنشر أي مشاركة من حسابك."
                  : "No data yet — you have not published a post from this account."
              }
              action={
                <Button variant="outline" size="sm" render={<Link href="/community/new" />}>
                  {lang === "ar" ? "اكتب مشاركة" : "Write a post"}
                </Button>
              }
            />
          ) : (
            <div className="flex flex-col gap-3">
              {articles.map((article) => {
                const status = STATUS_LABELS[article.status] ?? STATUS_LABELS.hidden;
                return (
                  <Card key={article.id} className="surface-premium elevate elevate-gold">
                    <CardContent className="p-4">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0">
                          <Link
                            href={`/community/${article.id}`}
                            className="text-sm font-semibold text-foreground hover:text-[var(--apple-blue)]"
                          >
                            {article.title}
                          </Link>
                          <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                            <span className={`rounded-full border px-2 py-0.5 ${status.className}`}>
                              {lang === "ar" ? status.ar : status.en}
                            </span>
                            <span>
                              {lang === "ar" ? "نُشر" : "Published"}{" "}
                              {formatDate(article.created_at, lang)}
                            </span>
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                          <Stat icon={Eye} value={article.views} label={lang === "ar" ? "مشاهدة" : "views"} />
                          <Stat icon={Heart} value={article.likes} label={lang === "ar" ? "إعجاب" : "likes"} />
                          <Stat icon={MessageSquare} value={article.comments} label={lang === "ar" ? "تعليق" : "comments"} />
                          <Stat icon={Reply} value={article.replies} label={lang === "ar" ? "رد" : "replies"} />
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Liked content */}
      <section className="mt-8">
        <SectionHeading
          icon={Heart}
          title={
            <span className="flex items-center gap-2">
              {lang === "ar" ? "ما أعجبني" : "Liked content"}
              <span className="text-xs font-normal text-muted-foreground/70">({likedPosts.length})</span>
            </span>
          }
        />
        <div className="mt-3">
          {likedPosts.length === 0 ? (
            <EmptyState
              text={
                lang === "ar"
                  ? "لم تُعجب بأي مقال بعد."
                  : "You have not liked any article yet."
              }
            />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {likedPosts.map((post) => (
                <Card key={post.id} className="border-border bg-card backdrop-blur-sm">
                  <CardContent className="flex items-center gap-3 p-4">
                    <div className="flex size-9 items-center justify-center rounded-full bg-rose-500/10">
                      <Heart className="size-4 text-rose-400" />
                    </div>
                    <div className="min-w-0">
                      <Link
                        href={`/community/${post.id}`}
                        className="truncate text-sm font-semibold text-foreground hover:text-[var(--apple-blue)]"
                      >
                        {post.title}
                      </Link>
                      <p className="text-[11px] text-muted-foreground">
                        {lang === "ar" ? "أعجبني في" : "Liked"} {formatDate(post.liked_at, lang)}
                      </p>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Comments on my articles */}
      <section className="mt-8">
        <SectionHeading
          icon={MessageSquare}
          title={
            <span className="flex items-center gap-2">
              {lang === "ar" ? "تعليقات على مقالاتك" : "Comments on my articles"}
              <span className="text-xs font-normal text-muted-foreground/70">({received.length})</span>
            </span>
          }
        />
        <div className="mt-3">
          {received.length === 0 ? (
            <EmptyState
              text={
                lang === "ar"
                  ? "لا توجد تعليقات على مقالاتك بعد."
                  : "Nobody has commented on your articles yet."
              }
            />
          ) : (
            <div className="flex flex-col gap-3">
              {received.map((comment) => (
                <Card key={comment.id} className="border-border bg-card backdrop-blur-sm">
                  <CardContent className="p-4">
                    <div className="flex items-center justify-between gap-3 text-[11px] text-muted-foreground">
                      <Link
                        href={`/community/${comment.post_id}`}
                        className="truncate font-medium text-foreground hover:text-[var(--apple-blue)]"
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
        </div>
      </section>

      {/* My comments */}
      <section className="mt-8">
        <SectionHeading
          icon={MessageSquare}
          title={
            <span className="flex items-center gap-2">
              {lang === "ar" ? "تعليقاتي وردودي" : "My comments & replies"}
              <span className="text-xs font-normal text-muted-foreground/70">
                ({totals?.comments ?? 0} · {totals?.replies ?? 0} {lang === "ar" ? "رد" : "replies"})
              </span>
            </span>
          }
        />
        <div className="mt-3">
          {comments.length === 0 ? (
            <EmptyState
              text={
                lang === "ar"
                  ? "لا توجد بيانات بعد — لم تكتب أي تعليق."
                  : "No data yet — you have not written a comment."
              }
            />
          ) : (
            <div className="flex flex-col gap-3">
              {comments.map((comment) => (
                <Card key={comment.id} className="border-border bg-card backdrop-blur-sm">
                  <CardContent className="p-4">
                    <div className="flex items-center justify-between gap-3 text-[11px] text-muted-foreground">
                      <Link
                        href={`/community/${comment.post_id}`}
                        className="truncate font-medium text-foreground hover:text-[var(--apple-blue)]"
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
                          {lang === "ar" ? "ردود على تعليقك" : "replies to your comment"}:{" "}
                          {comment.reply_count}
                        </span>
                      )}
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

function Stat({
  icon: Icon,
  value,
  label,
}: {
  icon: typeof Eye;
  value: number;
  label: string;
}) {
  return (
    <span className="inline-flex items-center gap-1" title={label}>
      <Icon className="size-3.5" />
      {value}
    </span>
  );
}

function EmptyState({ text, action }: { text: string; action?: React.ReactNode }) {
  return (
    <Card className="border-border bg-card">
      <CardContent className="flex flex-col items-center gap-3 p-8 text-center text-sm text-muted-foreground">
        <span>{text}</span>
        {action}
      </CardContent>
    </Card>
  );
}
