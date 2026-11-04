import { NextResponse } from "next/server";
import { getPublicFooter } from "@/lib/db";

export const dynamic = "force-dynamic";

/**
 * Public footer configuration.
 *
 * Only enabled sections and enabled links inside enabled sections are returned.
 * `no-store` keeps a hidden link from being served out of a browser, CDN or
 * proxy cache after the owner disables it.
 */
export async function GET() {
  try {
    const { sections, links } = await getPublicFooter();

    return NextResponse.json(
      {
        sections: sections.map((section) => ({
          key: section.key,
          title_ar: section.title_ar,
          title_en: section.title_en,
          sort_order: section.sort_order,
        })),
        links: links.map((link) => ({
          id: link.id,
          section_key: link.section_key,
          label_ar: link.label_ar,
          label_en: link.label_en,
          url: link.url,
          icon: link.icon,
          sort_order: link.sort_order,
        })),
      },
      {
        headers: {
          "Cache-Control": "no-store, max-age=0, s-maxage=0, must-revalidate",
        },
      }
    );
  } catch (error) {
    console.error("[API /footer] GET failed:", {
      message: (error as Error).message,
      timestamp: new Date().toISOString(),
    });
    return NextResponse.json({ error: "Failed to load the footer" }, { status: 500 });
  }
}
