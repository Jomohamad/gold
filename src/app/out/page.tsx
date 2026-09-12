import Link from "next/link";
import { ExternalLink, ArrowLeft, Home } from "lucide-react";
import { sanitizeUrl } from "@/lib/news-content";
import { BackButton } from "./back-button";

type Props = {
  searchParams: Promise<{ url?: string }>;
};

export default async function OutInterstitialPage({ searchParams }: Props) {
  const { url } = await searchParams;
  const safe = typeof url === "string" ? sanitizeUrl(url) : null;

  return (
    <div className="mx-auto flex max-w-lg flex-col items-center justify-center px-4 py-16 text-center sm:py-24">
      <div className="glass w-full rounded-2xl border border-border/50 p-8">
        <div className="mx-auto mb-4 flex size-14 items-center justify-center rounded-2xl bg-gold/10">
          <ExternalLink className="size-7 text-gold" />
        </div>

        {safe ? (
          <>
            <h1 className="text-xl font-bold text-foreground">مغادرة الموقع</h1>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              أنت على وشك الانتقال إلى موقع خارجي ليس تحت إدارتنا. الموقع لا يتحمل
              مسؤولية محتواه أو سياسة الخصوصية الخاصة به.
            </p>

            <div className="mt-5 rounded-xl border border-border/40 bg-muted/40 px-4 py-3">
              <p className="text-xs text-muted-foreground">الوجهة</p>
              <p className="mt-1 break-all text-sm font-medium text-foreground">
                {new URL(safe).host}
              </p>
            </div>

            <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-center">
              <a
                href={safe}
                target="_blank"
                rel="noopener noreferrer nofollow"
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#FBBF24] px-5 py-2.5 text-sm font-semibold text-black transition-colors hover:bg-[#F59E0B]"
              >
                <ExternalLink className="size-4" />
                متابعة إلى الموقع
              </a>
              <BackButton fallbackHref="/" />
            </div>
          </>
        ) : (
          <>
            <h1 className="text-xl font-bold text-foreground">رابط غير صالح</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              الرابط الذي حاولت فتحه غير صالح أو غير مسموح به.
            </p>
            <Link
              href="/"
              className="mt-6 inline-flex items-center justify-center gap-2 rounded-lg bg-[#FBBF24] px-5 py-2.5 text-sm font-semibold text-black transition-colors hover:bg-[#F59E0B]"
            >
              <Home className="size-4" />
              العودة إلى الرئيسية
            </Link>
          </>
        )}
      </div>
    </div>
  );
}