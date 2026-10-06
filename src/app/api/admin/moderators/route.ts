import { NextRequest, NextResponse } from "next/server";
import { ensureDbInit, requireOwner } from "@/lib/admin-auth";
import {
  createModerator,
  deleteModerator,
  listModerators,
  updateModerator,
  type ModeratorPatch,
} from "@/lib/moderators";
import { parseModeratorPermissions } from "@/lib/admin-permissions";

/**
 * Moderator account management - OWNER ONLY.
 *
 * The owner list lives behind `requireOwner`, so no moderator can ever create,
 * edit, suspend or delete other moderators, grant permissions, or read this
 * list. Public payloads never include password hashes or nonces.
 */
export async function GET(request: NextRequest) {
  const authError = await requireOwner(request);
  if (authError) return authError;

  try {
    await ensureDbInit();
    const moderators = await listModerators();
    return NextResponse.json({ moderators });
  } catch (error) {
    console.error("admin moderators GET error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const authError = await requireOwner(request);
  if (authError) return authError;

  try {
    await ensureDbInit();
    const body = await request.json();

    const name = typeof body.name === "string" ? body.name : "";
    const email = typeof body.email === "string" ? body.email : "";
    const password = typeof body.password === "string" ? body.password : "";
    const permissions = parseModeratorPermissions(body.permissions);

    if (permissions.length === 0) {
      return NextResponse.json(
        { error: "Grant at least one permission to this moderator." },
        { status: 400 }
      );
    }

    const created = await createModerator({ name, email, password, permissions });
    if (!created.ok) {
      return NextResponse.json({ error: created.error }, { status: 400 });
    }

    return NextResponse.json(
      { message: "Moderator created", moderator: (await listModerators()).find((m) => m.id === created.id) },
      { status: 201 }
    );
  } catch (error) {
    console.error("admin moderators POST error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  const authError = await requireOwner(request);
  if (authError) return authError;

  try {
    await ensureDbInit();
    const body = await request.json();

    const id = Number(body.id);
    if (!Number.isInteger(id) || id <= 0) {
      return NextResponse.json({ error: "Invalid moderator id" }, { status: 400 });
    }

    const patch: ModeratorPatch = {};
    if (typeof body.name === "string") patch.name = body.name;
    if (typeof body.email === "string") patch.email = body.email;
    if (body.permissions !== undefined) patch.permissions = parseModeratorPermissions(body.permissions);
    if (typeof body.status === "string") patch.status = body.status as ModeratorPatch["status"];
    if (typeof body.suspension_reason === "string") patch.suspension_reason = body.suspension_reason;
    if (typeof body.suspension_expires_at === "string" || body.suspension_expires_at === null) {
      patch.suspension_expires_at = body.suspension_expires_at;
    }
    if (typeof body.password === "string" && body.password.length > 0) patch.password = body.password;

    if (body.permissions !== undefined && patch.permissions && patch.permissions.length === 0) {
      return NextResponse.json(
        { error: "A moderator must keep at least one permission." },
        { status: 400 }
      );
    }

    const result = await updateModerator(id, patch);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }

    return NextResponse.json({ message: "Moderator updated" });
  } catch (error) {
    console.error("admin moderators PUT error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  const authError = await requireOwner(request);
  if (authError) return authError;

  try {
    await ensureDbInit();
    const { searchParams } = new URL(request.url);
    const id = Number(searchParams.get("id"));
    if (!Number.isInteger(id) || id <= 0) {
      return NextResponse.json({ error: "Invalid moderator id" }, { status: 400 });
    }

    await deleteModerator(id);
    return NextResponse.json({ message: "Moderator deleted" });
  } catch (error) {
    console.error("admin moderators DELETE error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
