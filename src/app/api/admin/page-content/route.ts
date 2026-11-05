import { NextRequest, NextResponse } from "next/server";
import { requirePermission, ensureDbInit } from "@/lib/admin-auth";
import { CONTENT_PAGES, resolvePageContent } from "@/lib/page-content";

export const dynamic = "force-dynamic";

/** Summary of every content-managed page, shown as the Admin → Pages list. */
export async function GET(request: NextRequest) {
  const authError = await requirePermission(request, "pages:write");
  if (authError) return authError;

  try {
    await ensureDbInit();

    const pages = await Promise.all(
      CONTENT_PAGES.map(async (page) => {
        const fields = await resolvePageContent(page.slug);
        const edited = fields?.filter((f) => f.edited).length ?? 0;
        return {
          slug: page.slug,
          href: page.href,
          labelKey: page.labelKey,
          fieldCount: fields?.length ?? 0,
          editedCount: edited,
          status: edited > 0 ? "customized" : "default",
        };
      })
    );

    return NextResponse.json({ pages });
  } catch (error) {
    console.error("admin page-content list error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}