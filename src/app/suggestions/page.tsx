import { requirePageEnabled } from "@/lib/page-guard";
import { SuggestionsContent } from "./suggestions-content";

export const dynamic = "force-dynamic";

/**
 * Server wrapper so the Admin -> Pages "Suggestions" switch is enforced on the
 * route itself, matching every other togglable page. The form itself stays a
 * client component.
 */
export default async function SuggestionsPage() {
  await requirePageEnabled("suggestions");
  return <SuggestionsContent />;
}
