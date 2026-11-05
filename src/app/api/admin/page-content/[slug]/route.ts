import { NextRequest, NextResponse } from "next/server";
import { requirePermission, ensureDbInit } from "@/lib/admin-auth";
import { getContentPage, resolvePageContent, savePageContent } from "@/lib/page-content";

export const dynamic = "force-dynamic";

export async function PUT(request: NextRequest, context: { params: Promise<{ slug: string }> }) {
  const authError = await requirePermission(request, "pages:write");
  if (authError) return authError;

  const { slug } = await context.params;
  if (!getContentPage(slug)) {
    return NextResponse.json({ error: "Not a content-managed page" }, { status: 404 });
  }

  try {
    await ensureDbInit();

    const body = await request.json().catch(() => null);
    if (body === null) {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }

    const values = body?.values;
    if (!values || typeof values !== "object" || Array.isArray(values)) {
      return NextResponse.json({ error: "values required" }, { status: 400 });
    }

    const arValues = Object.entries(values).filter(([, v]) => typeof (v as { ar?: unknown })?.ar === "string");
    const enValues = Object.entries(values).filter(([, v]) => typeof (v as { en?: unknown })?.en === "string");
    if (arValues.length === 0 && enValues.length === 0) {
      return NextResponse.json({ error: "no Arabic or English values provided" }, { status: 400 });
    }

    await savePageContent(slug, values);

    // Return the stored result so the editor shows what was actually persisted
    // (including the default that fills any field left empty).
    const fields = await resolvePageContent(slug);
    return NextResponse.json({
      message: "Page content saved",
      slug,
      editedCount: fields?.filter((f) => f.edited).length ?? 0,
      fields: fields ?? [],
    });
  } catch (error) {
    // Diagnostics stay server-side; the browser only receives a safe message.
    console.error("[page-content] PUT failed:", {
      slug,
      message: (error as Error).message,
      url: `/api/admin/page-content/${slug}`,
      timestamp: new Date().toISOString(),
    });
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}