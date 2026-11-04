import { permanentRedirect } from "next/navigation";

export const dynamic = "force-dynamic";

/**
 * Backwards compatibility: analytics moved into the News section. The proxy
 * still enforces `page_analytics_enabled` for this path, and every internal link
 * now points at `/news/analytics`, but old bookmarks and search results keep
 * working through a permanent redirect.
 */
export default function AnalyticsPage() {
  permanentRedirect("/news/analytics");
}
