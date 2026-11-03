"use client";

import { useMemo } from "react";
import {
  parseRichContent,
  sanitizeUrl,
  extractYouTubeId,
  type NewsBlock,
} from "@/lib/news-content";

function InlineLink({ url, children }: { url: string; children: React.ReactNode }) {
  const safe = sanitizeUrl(url);
  if (!safe) return <>{children}</>;
  return (
    <a
      href={safe}
      target="_blank"
      rel="noopener noreferrer"
      className="font-medium text-[var(--apple-blue)] underline decoration-gold/40 underline-offset-2 transition-colors hover:decoration-gold"
    >
      {children}
    </a>
  );
}

function ParagraphBlock({ block }: { block: Extract<NewsBlock, { type: "paragraph" }> }) {
  return (
    <p className="leading-relaxed text-muted-foreground">
      {block.segments.map((segment, i) => (
        <span key={i}>
          {segment.url ? (
            <InlineLink url={segment.url}>{segment.text}</InlineLink>
          ) : segment.bold ? (
            <strong className="font-semibold text-foreground">{segment.text}</strong>
          ) : segment.italic ? (
            <em>{segment.text}</em>
          ) : (
            segment.text
          )}
        </span>
      ))}
    </p>
  );
}

function ImageBlock({ block }: { block: Extract<NewsBlock, { type: "image" }> }) {
  return (
    <div className="overflow-hidden rounded-xl border border-border bg-muted/30">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={block.url}
        alt={block.alt}
        className="h-auto w-full rounded-xl object-contain"
      />
    </div>
  );
}

function AudioBlock({ block }: { block: Extract<NewsBlock, { type: "audio" }> }) {
  return (
    <div className="rounded-xl border border-border bg-card px-3 py-2">
      <audio controls preload="none" className="w-full" src={block.url} />
    </div>
  );
}

function VideoBlock({ block }: { block: Extract<NewsBlock, { type: "video" }> }) {
  const youtubeId = extractYouTubeId(block.url);
  if (youtubeId) {
    return (
      <div className="relative aspect-video w-full overflow-hidden rounded-xl border border-border bg-black">
        <iframe
          src={`https://www.youtube-nocookie.com/embed/${youtubeId}`}
          title="news-video"
          loading="lazy"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
          className="absolute inset-0 h-full w-full"
        />
      </div>
    );
  }
  return (
    <div className="overflow-hidden rounded-xl border border-border bg-black">
      <video controls preload="none" className="aspect-video h-auto w-full" src={block.url} />
    </div>
  );
}

export function RichNewsContent({ raw }: { raw: string }) {
  const blocks = useMemo(() => parseRichContent(raw), [raw]);
  if (!raw || !blocks.length) return null;

  return (
    <div className="space-y-4">
      {blocks.map((block, i) => {
        switch (block.type) {
          case "heading":
            return (
              <h2 key={i} className="text-[17px] leading-snug font-semibold tracking-[-0.02em] leading-relaxed text-foreground">
                {block.text}
              </h2>
            );
          case "paragraph":
            return <ParagraphBlock key={i} block={block} />;
          case "image":
            return <ImageBlock key={i} block={block} />;
          case "audio":
            return <AudioBlock key={i} block={block} />;
          case "video":
            return <VideoBlock key={i} block={block} />;
          default:
            return null;
        }
      })}
    </div>
  );
}

export { excerptFromContent, richContentToPlainText } from "@/lib/news-content";