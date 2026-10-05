import Link from "next/link";
import { MessagesSquare, PenSquare, Clock, Heart, MessageSquare, Eye } from "lucide-react";
import { getCommunityPosts } from "@/lib/community-data";
import { requirePageEnabled } from "@/lib/page-guard";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "منتدى المجتمع - أسعار الذهب",
  description: "انضم إلى مناقشات مجتمع أسعار الذهب في مصر وشارك آراءك وتجاربك.",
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

export default async function CommunityPage() {
  await requirePageEnabled("community");

  const { posts, total } = await getCommunityPosts(1, 20);

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-xl bg-gold/10">
            <MessagesSquare className="size-5 text-gold" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-foreground">منتدى المجتمع</h1>
            <p className="text-sm text-muted-foreground">
              مناقشات حول أسعار الذهب والشراء والبيع والادخار
            </p>
          </div>
        </div>
        <Link
          href="/community/new"
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#FBBF24] px-4 py-2.5 text-sm font-semibold text-black transition-colors hover:bg-[#F59E0B]"
        >
          <PenSquare className="size-4" />
          مشاركة جديدة
        </Link>
      </div>

      <div className="mt-8 flex flex-col gap-3">
        {posts.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-border/40 bg-card/40 py-20 text-center">
            <MessagesSquare className="mb-3 size-10 text-muted-foreground/40" />
            <p className="text-lg font-semibold text-foreground">لا توجد مشاركات بعد</p>
            <p className="mt-1 text-sm text-muted-foreground">
              كن أول من يبدأ نقاشاً في مجتمع الذهب!
            </p>
          </div>
        ) : (
          posts.map((post) => (
            <Link
              key={post.id}
              href={`/community/${post.id}`}
              className="glass group flex flex-col gap-2 rounded-xl border border-border/40 p-5 transition-colors hover:border-gold/30"
            >
              <h2 className="text-base font-bold text-foreground group-hover:text-gold">
                {post.title}
              </h2>
              <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1">
                  <Clock className="size-3" />
                  {formatDate(post.created_at, "ar")}
                </span>
                <span>بواسطة {post.author_name}</span>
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
          هناك {total - posts.length} مشاركات أخرى
        </div>
      )}
    </div>
  );
}