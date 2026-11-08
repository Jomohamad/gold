import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { isReservedUnknownRoute } from "@/lib/public-unknown-route";

/**
 * Catch-all for unknown public URLs.
 *
 * A URL that does not belong to a real route used to render the framework's
 * 404 page, which is fine for crawlers but a dead end for visitors. This route
 * sends them to the homepage instead.
 *
 * Operational/private prefixes are deliberately excluded: an unknown `/api`,
 * `/admin`, `/_next`, `/.well-known` or auth path must keep its framework
 * 404/JSON behaviour instead of being redirected to a marketing page. Static
 * assets never reach this route because the proxy matcher excludes them.
 */
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string[] }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const pathname = `/${(slug ?? []).join("/")}`;
  if (isReservedUnknownRoute(pathname)) return { title: "404" };
  // The redirect itself must never be indexed as a real page.
  return { title: "Redirecting…", robots: { index: false, follow: false } };
}

export default async function UnknownPublicPage({ params }: Props) {
  const { slug } = await params;
  const pathname = `/${(slug ?? []).join("/")}`;

  if (isReservedUnknownRoute(pathname)) notFound();

  // Server-side redirect: the browser address bar moves to the homepage and the
  // unknown path is never rendered. `dynamic = "force-dynamic"` keeps the
  // response uncached.
  redirect("/");
}
