import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, Clock, User } from "lucide-react";
import { getCommunityPost } from "@/lib/community-data";
import { requirePageEnabled } from "@/lib/page-guard";
import { CommunityRichContent } from "@/components/community/CommunityRichContent";
import { ReportButton } from "./report-button";
import { PostEngagement } from "./post-engagement";

export const dynamic = "force-dynamic";

function formatDate(value: string): string {
  const d = new Date(value);
  if (isNaN(d.getTime())) return value;
  return d.toLocaleDateString("ar-EG", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

type Props = { params: Promise<{ id: string }> };

export default async function CommunityPostPage({ params }: Props) {
  await requirePageEnabled("community");
  const { id } = await params;
  const numId = Number(id);
  if (!Number.isInteger(numId) || numId <= 0) notFound();

  const post = await getCommunityPost(numId);
  if (!post) notFound();

  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 lg:px-8">
      <Link
        href="/community"
        className="flex w-fit items-center gap-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-[var(--apple-blue)]"
      >
        <ArrowRight className="size-4" />
        العودة إلى المنتدى
      </Link>

      <article className="bg-card mt-6 rounded-2xl border border-border p-6 sm:p-8">
        <h1 className="break-words text-[28px] leading-[1.1] font-semibold tracking-[-0.02em] leading-relaxed text-foreground sm:text-3xl">
          {post.title}
        </h1>

        <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1">
            <User className="size-3" />
            {post.author_name}
          </span>
          <span className="inline-flex items-center gap-1">
            <Clock className="size-3" />
            {formatDate(post.created_at)}
          </span>
        </div>

        <div className="mt-6 border-t border-border pt-6">
          <CommunityRichContent raw={post.content} />
        </div>
      </article>

      <div className="mt-4 flex justify-end">
        <ReportButton postId={post.id} />
      </div>

      <PostEngagement postId={post.id} />
    </div>
  );
}