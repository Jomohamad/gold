import { NextRequest, NextResponse } from "next/server";
import { authCheck, ensureDbInit } from "@/lib/admin-auth";
import { getContentPage, resolvePageContent, savePageContent } from "@/lib/page-content";

export const dynamic = "force-dynamic";

export async function PUT(request: NextRequest, context: { params: Promise<{ slug: string }> }) {
  const authError = await authCheck(request, ["owner", "admin"]);
  if (authError) return authError;

  const { slug } = await context.params;
  if (!getContentPage(slug)) {
    return NextResponse.json({ error: "Not a content-managed page" }, { status: 404 });
  }

  try {
    await ensureDbInit();

    const body = await request.json();
    const values = body?.values;
    if (!values || typeof values !== "object") {
      return NextResponse.json({ error: "values required" }, { status: 400 });
    }

    const arValues = Object.entries(values).filter(([, v]) => typeof (v as { ar?: unknown })?.ar === "string");
    const enValues = Object.entries(values).filter(([, v]) => typeof (v as { en?: unknown })?.en === "string");
    if (arValues.length === 0 && enValues.length === 0) {
      return NextResponse.json({ error: "no Arabic or English values provided" }, { status: 400 });
    }

    await savePageContent(slug, values);

    const fields = await resolvePageContent(slug);
    return NextResponse.json({
      message: "Page content saved",
      slug,
      editedCount: fields?.filter((f) => f.edited).length ?? 0,
    });
  } catch (error) {
    console.error("admin page-content PUT error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}