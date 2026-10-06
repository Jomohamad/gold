import { NextRequest, NextResponse } from "next/server";
import { ensureDbInit } from "@/lib/admin-auth";
import { getContentPage, resolvePageContent } from "@/lib/page-content";

export const dynamic = "force-dynamic";

/**
 * Read-only page content for the public site. Exposes exactly the fields
 * declared in the page registry (which are already rendered on the public
 * pages) and nothing else from the database.
 */
export async function GET(_request: NextRequest, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;

  if (!getContentPage(slug)) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  try {
    await ensureDbInit();
    const fields = await resolvePageContent(slug);
    return NextResponse.json({
      slug,
      fields: fields?.map(({ id, group, label, ar, en, edited, multiline }) => ({
        id,
        group,
        label,
        ar,
        en,
        edited,
        multiline: Boolean(multiline),
      })),
    });
  } catch (error) {
    // A content lookup must never take a public page down: the pages fall
    // back to their shipped defaults when this fails.
    console.error("page content GET error:", error);
    return NextResponse.json({ slug, fields: null }, { status: 200 });
  }
}