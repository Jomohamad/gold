import Link from "next/link";
import { ExternalLink, Home } from "lucide-react";
import { sanitizeUrl } from "@/lib/news-content";
import { getServerTranslator } from "@/lib/server-language";
import { BackButton } from "./back-button";

type Props = {
  searchParams: Promise<{ url?: string }>;
};

export default async function OutInterstitialPage({ searchParams }: Props) {
  const { url } = await searchParams;
  const safe = typeof url === "string" ? sanitizeUrl(url) : null;
  const { t } = await getServerTranslator();

  return (
    <div className="mx-auto flex max-w-lg flex-col items-center justify-center px-4 py-16 text-center sm:py-24">
      <div className="bg-card w-full rounded-2xl border border-border p-8">
        <div className="mx-auto mb-4 flex size-14 items-center justify-center rounded-full bg-secondary">
          <ExternalLink className="size-7 text-[var(--apple-blue)]" />
        </div>

        {safe ? (
          <>
            <h1 className="text-[21px] leading-snug font-semibold tracking-[-0.02em] text-foreground">{t("out.title")}</h1>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              {t("out.description")}
            </p>

            <div className="mt-5 rounded-xl border border-border bg-muted/40 px-4 py-3">
              <p className="text-xs text-muted-foreground">{t("out.destination")}</p>
              <p className="mt-1 break-all text-sm font-medium text-foreground">
                {new URL(safe).host}
              </p>
            </div>

            <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-center">
              <a
                href={safe}
                target="_blank"
                rel="noopener noreferrer nofollow"
                className="inline-flex items-center justify-center gap-2 rounded-full bg-[var(--apple-pricing-blue)] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[color-mix(in_srgb,var(--apple-pricing-blue)_88%,black)]"
              >
                <ExternalLink className="size-4" />
                {t("out.continue")}
              </a>
              <BackButton fallbackHref="/" />
            </div>
          </>
        ) : (
          <>
            <h1 className="text-[21px] leading-snug font-semibold tracking-[-0.02em] text-foreground">{t("out.invalidTitle")}</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              {t("out.invalidDescription")}
            </p>
            <Link
              href="/"
              className="mt-6 inline-flex items-center justify-center gap-2 rounded-full bg-[var(--apple-pricing-blue)] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[color-mix(in_srgb,var(--apple-pricing-blue)_88%,black)]"
            >
              <Home className="size-4" />
              {t("out.backHome")}
            </Link>
          </>
        )}
      </div>
    </div>
  );
}
