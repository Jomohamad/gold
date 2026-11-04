import { NextRequest, NextResponse } from "next/server";
import { ensureDbInit, requireOwner } from "@/lib/admin-auth";
import {
  createFooterLink,
  deleteFooterLink,
  listFooterLinks,
  listFooterSections,
  reorderFooterLinks,
  updateFooterLink,
  updateFooterSection,
} from "@/lib/db";
import {
  normalizeFooterIcon,
  normalizeFooterSectionKey,
  normalizeFooterText,
  normalizeFooterUrl,
  type FooterLinkInput,
  type FooterSectionKey,
} from "@/lib/footer";

export const dynamic = "force-dynamic";

/** Normalises and validates one link, returning safe client errors. */
function parseLinkInput(
  body: Record<string, unknown>
):
  | { ok: true; value: FooterLinkInput }
  | { ok: false; error: string } {
  const section_key = normalizeFooterSectionKey(body.section_key);
  if (!section_key) {
    return { ok: false, error: "A valid footer section is required" };
  }

  const label_ar = normalizeFooterText(body.label_ar);
  const label_en = normalizeFooterText(body.label_en);
  if (!label_ar && !label_en) {
    return { ok: false, error: "A link name is required (Arabic or English)" };
  }

  const url = normalizeFooterUrl(body.url);
  if (!url) {
    return {
      ok: false,
      error: "A valid URL is required (https://…, mailto:…, tel:… or a path starting with /)",
    };
  }

  return {
    ok: true,
    value: {
      section_key,
      label_ar,
      label_en,
      url,
      icon: normalizeFooterIcon(body.icon),
      is_active: body.is_active === false || body.is_active === 0 || body.is_active === "0" ? 0 : 1,
    },
  };
}

/** Every section and link, including disabled ones. Owner only. */
export async function GET(request: NextRequest) {
  const authError = await requireOwner(request);
  if (authError) return authError;

  try {
    await ensureDbInit();
    const [sections, links] = await Promise.all([
      listFooterSections(true),
      listFooterLinks(true),
    ]);
    return NextResponse.json({ sections, links });
  } catch (error) {
    console.error("[admin footer] GET failed:", {
      message: (error as Error).message,
      url: "/api/admin/footer",
      timestamp: new Date().toISOString(),
    });
    return NextResponse.json({ error: "Failed to load the footer" }, { status: 500 });
  }
}

/** Adds a link to a section. */
export async function POST(request: NextRequest) {
  const authError = await requireOwner(request);
  if (authError) return authError;

  try {
    await ensureDbInit();
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }

    const parsed = parseLinkInput(body);
    if (!parsed.ok) {
      return NextResponse.json({ error: parsed.error }, { status: 400 });
    }

    const id = await createFooterLink(parsed.value);
    return NextResponse.json({ id, message: "Link added" }, { status: 201 });
  } catch (error) {
    console.error("[admin footer] POST failed:", {
      message: (error as Error).message,
      url: "/api/admin/footer",
      timestamp: new Date().toISOString(),
    });
    return NextResponse.json({ error: "Failed to add the link" }, { status: 500 });
  }
}

/**
 * Updates one link, one section's title/visibility, or a section's link order.
 *
 * Body shapes:
 *   { id, section_key, label_ar, label_en, url, icon, is_active }
 *   { section: { id, title_ar, title_en, is_active } }
 *   { section_key, order: [3, 1, 2] }
 */
export async function PUT(request: NextRequest) {
  const authError = await requireOwner(request);
  if (authError) return authError;

  try {
    await ensureDbInit();
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }

    // Reorder a single section's links.
    if (Array.isArray(body.order)) {
      const section_key = normalizeFooterSectionKey(body.section_key);
      if (!section_key) {
        return NextResponse.json({ error: "A valid footer section is required" }, { status: 400 });
      }
      const ids = body.order
        .map((value) => Number(value))
        .filter((value) => Number.isInteger(value) && value > 0);
      if (ids.length === 0) {
        return NextResponse.json({ error: "order must be a list of ids" }, { status: 400 });
      }
      await reorderFooterLinks(section_key as FooterSectionKey, ids);
      return NextResponse.json({ message: "Order updated" });
    }

    // Update one section's title and/or visibility.
    if (body.section && typeof body.section === "object") {
      const section = body.section as Record<string, unknown>;
      const id = Number(section.id);
      if (!Number.isInteger(id) || id <= 0) {
        return NextResponse.json({ error: "A valid section id is required" }, { status: 400 });
      }

      const title_ar = normalizeFooterText(section.title_ar);
      const title_en = normalizeFooterText(section.title_en);
      if (!title_ar && !title_en) {
        return NextResponse.json(
          { error: "A section title is required (Arabic or English)" },
          { status: 400 }
        );
      }

      await updateFooterSection(id, {
        title_ar,
        title_en,
        is_active:
          section.is_active === false || section.is_active === 0 || section.is_active === "0"
            ? 0
            : 1,
      });
      return NextResponse.json({ id, message: "Section updated" });
    }

    const id = Number(body.id);
    if (!Number.isInteger(id) || id <= 0) {
      return NextResponse.json({ error: "A valid id is required" }, { status: 400 });
    }

    const parsed = parseLinkInput(body);
    if (!parsed.ok) {
      return NextResponse.json({ error: parsed.error }, { status: 400 });
    }

    await updateFooterLink(id, parsed.value);
    return NextResponse.json({ id, message: "Link updated" });
  } catch (error) {
    console.error("[admin footer] PUT failed:", {
      message: (error as Error).message,
      url: "/api/admin/footer",
      timestamp: new Date().toISOString(),
    });
    return NextResponse.json({ error: "Failed to update the footer" }, { status: 500 });
  }
}

/** Deletes one link. */
export async function DELETE(request: NextRequest) {
  const authError = await requireOwner(request);
  if (authError) return authError;

  try {
    await ensureDbInit();
    const id = Number(new URL(request.url).searchParams.get("id"));
    if (!Number.isInteger(id) || id <= 0) {
      return NextResponse.json({ error: "A valid id is required" }, { status: 400 });
    }

    await deleteFooterLink(id);
    return NextResponse.json({ message: "Link deleted" });
  } catch (error) {
    console.error("[admin footer] DELETE failed:", {
      message: (error as Error).message,
      url: "/api/admin/footer",
      timestamp: new Date().toISOString(),
    });
    return NextResponse.json({ error: "Failed to delete the link" }, { status: 500 });
  }
}
