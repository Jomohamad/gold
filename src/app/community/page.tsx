import Link from "next/link";
import type { Metadata } from "next";
import { MessagesSquare, PenSquare, Clock, Heart, MessageSquare, Eye } from "lucide-react";
import { getCommunityPosts } from "@/lib/community-data";
import { requirePageEnabled } from "@/lib/page-guard";
import { getServerTranslator } from "@/lib/server-language";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getServerTranslator();
  return {
    title: t("community.title"),
    description: t("community.metaDescription"),
  };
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

export default async function CommunityPage() {
  await requirePageEnabled("community");

  const { lang, t } = await getServerTranslator();
  const { posts, total } = await getCommunityPosts(1, 20);
  const format = (key: string, values: Record<string, string | number>) =>
    Object.entries(values).reduce(
      (text, [name, value]) => text.replace(`{${name}}`, String(value)),
      t(key)
    );

  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-full bg-secondary">
            <MessagesSquare className="size-5 text-[var(--apple-blue)]" />
          </div>
          <div>
            <h1 className="text-[28px] leading-[1.1] font-semibold tracking-[-0.02em] text-foreground">{t("community.title")}</h1>
            <p className="text-sm text-muted-foreground">
              {t("community.subtitle")}
            </p>
          </div>
        </div>
        <Link
          href="/community/new"
          className="inline-flex items-center justify-center gap-2 rounded-full bg-[var(--apple-pricing-blue)] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[color-mix(in_srgb,var(--apple-pricing-blue)_88%,black)]"
        >
          <PenSquare className="size-4" />
          {t("community.newPost")}
        </Link>
      </div>

      <div className="mt-8 flex flex-col gap-3">
        {posts.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-border bg-card py-20 text-center">
            <MessagesSquare className="mb-3 size-10 text-muted-foreground/40" />
            <p className="text-[17px] leading-snug font-semibold tracking-[-0.02em] text-foreground">{t("community.emptyTitle")}</p>
            <p className="mt-1 text-sm text-muted-foreground">
              {t("community.emptyDescription")}
            </p>
          </div>
        ) : (
          posts.map((post) => (
            <Link
              key={post.id}
              href={`/community/${post.id}`}
              className="bg-card group flex flex-col gap-2 rounded-xl border border-border p-5 transition-colors hover:border-[var(--apple-blue)]/30"
            >
              <h2 className="text-base font-semibold text-foreground group-hover:text-[var(--apple-blue)]">
                {post.title}
              </h2>
              <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1">
                  <Clock className="size-3" />
                  {formatDate(post.created_at, lang)}
                </span>
                <span>{t("community.by").replace("{name}", post.author_name)}</span>
                <span className="inline-flex items-center gap-1">
                  <Eye className="size-3" />
                  {post.views}
                </span>
                <span className="inline-flex items-center gap-1">
                  <Heart className="size-3" />
                  {post.likes}
                </span>
                <span className="inline-flex items-center gap-1">
                  <MessageSquare className="size-3" />
                  {post.comments}
                  {post.replies > 0 ? ` (${post.replies})` : ""}
                </span>
              </div>
            </Link>
          ))
        )}
      </div>

      {total > posts.length && (
        <div className="mt-6 text-center text-xs text-muted-foreground">
          {format("community.morePosts", { count: total - posts.length })}
        </div>
      )}
    </div>
  );
}
