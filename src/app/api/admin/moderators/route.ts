import { NextRequest, NextResponse } from "next/server";
import { ensureDbInit, requireOwnerSession } from "@/lib/admin-auth";
import {
  createModerator,
  deleteModerator,
  findModeratorById,
  findModeratorByPublicId,
  listModerators,
  revokeModeratorSessions,
  updateModerator,
  type ModeratorPatch,
  type ModeratorRow,
} from "@/lib/moderators";
import { parseModeratorPermissions } from "@/lib/admin-permissions";
import { recordSecurityEvent } from "@/lib/audit";
import { getClientIp } from "@/lib/rate-limit";

/**
 * Staff account management - OWNER ONLY.
 *
 * The owner list lives behind `requireOwnerSession`, so no admin/moderator can
 * ever create, edit, suspend or delete staff, grant permissions, revoke
 * sessions, or read this list. Public payloads never include password hashes,
 * nonces or numeric primary keys; callers address accounts by `public_id`.
 */
export async function GET(request: NextRequest) {
  const auth = await requireOwnerSession(request);
  if (auth instanceof NextResponse) return auth;

  try {
    await ensureDbInit();
    const moderators = await listModerators();
    return NextResponse.json({ moderators });
  } catch (error) {
    console.error("admin moderators GET error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

async function resolveTarget(body: {
  public_id?: unknown;
  id?: unknown;
}): Promise<ModeratorRow | null> {
  if (typeof body.public_id === "string" && body.public_id.trim()) {
    return findModeratorByPublicId(body.public_id);
  }
  // Backward-compatible fallback for older panel builds. Numeric ids are never
  // returned by this API; they are only accepted from an already-authenticated
  // owner request.
  const id = Number(body.id);
  if (Number.isInteger(id) && id > 0) return findModeratorById(id);
  return null;
}

export async function POST(request: NextRequest) {
  const auth = await requireOwnerSession(request);
  if (auth instanceof NextResponse) return auth;

  try {
    await ensureDbInit();
    const body = await request.json().catch(() => ({}));

    const name = typeof body.name === "string" ? body.name : "";
    const email = typeof body.email === "string" ? body.email : "";
    const password = typeof body.password === "string" ? body.password : "";
    const role = body.role === "admin" ? "admin" : "moderator";
    const permissions = parseModeratorPermissions(body.permissions);

    if (permissions.length === 0) {
      return NextResponse.json(
        { error: "Grant at least one permission to this account." },
        { status: 400 }
      );
    }

    const created = await createModerator({
      name,
      email,
      password,
      permissions,
      role,
      actorEmail: auth.email,
    });
    if (!created.ok) {
      return NextResponse.json({ error: created.error }, { status: 400 });
    }

    await recordSecurityEvent({
      eventType: "staff_account_created",
      actor: auth.email,
      role: auth.role,
      ip: getClientIp(request),
      userAgent: request.headers.get("user-agent") ?? "",
      success: true,
      target: created.publicId ?? email,
      metadata: {
        target_email: email,
        target_role: role,
        permission_count: permissions.length,
        permissions,
      },
    });

    return NextResponse.json(
      {
        message: "Staff account created",
        moderator: (await listModerators()).find((m) => m.public_id === created.publicId),
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("admin moderators POST error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  const auth = await requireOwnerSession(request);
  if (auth instanceof NextResponse) return auth;

  try {
    await ensureDbInit();
    const body = await request.json().catch(() => ({}));
    const target = await resolveTarget(body);
    if (!target) {
      return NextResponse.json({ error: "Staff account not found" }, { status: 404 });
    }

    if (body.action === "revoke-sessions") {
      const result = await revokeModeratorSessions(target.id, auth.email);
      if (!result.ok) {
        return NextResponse.json({ error: result.error }, { status: 400 });
      }
      await recordSecurityEvent({
        eventType: "staff_sessions_revoked",
        actor: auth.email,
        role: auth.role,
        ip: getClientIp(request),
        userAgent: request.headers.get("user-agent") ?? "",
        success: true,
        target: target.public_id,
        metadata: { target_email: target.email, target_role: target.role },
      });
      return NextResponse.json({ message: "Sessions revoked" });
    }

    const patch: ModeratorPatch = {};
    if (typeof body.name === "string") patch.name = body.name;
    if (typeof body.email === "string") patch.email = body.email;
    if (body.role === "admin" || body.role === "moderator") patch.role = body.role;
    if (body.permissions !== undefined) patch.permissions = parseModeratorPermissions(body.permissions);
    if (typeof body.status === "string") patch.status = body.status as ModeratorPatch["status"];
    if (typeof body.suspension_reason === "string") patch.suspension_reason = body.suspension_reason;
    if (typeof body.suspension_expires_at === "string" || body.suspension_expires_at === null) {
      patch.suspension_expires_at = body.suspension_expires_at;
    }
    if (typeof body.password === "string" && body.password.length > 0) patch.password = body.password;

    if (body.permissions !== undefined && patch.permissions && patch.permissions.length === 0) {
      return NextResponse.json(
        { error: "An account must keep at least one permission." },
        { status: 400 }
      );
    }

    const result = await updateModerator(target.id, patch, auth.email);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }

    const changed = Object.keys(patch).filter((key) => key !== "password");
    await recordSecurityEvent({
      eventType: patch.permissions !== undefined ? "staff_permissions_changed" : "staff_account_updated",
      actor: auth.email,
      role: auth.role,
      ip: getClientIp(request),
      userAgent: request.headers.get("user-agent") ?? "",
      success: true,
      target: target.public_id,
      metadata: {
        target_email: target.email,
        changed,
        target_role: patch.role ?? target.role,
        permissions: patch.permissions,
        status: patch.status,
        password_reset: patch.password !== undefined,
      },
    });

    return NextResponse.json({ message: "Staff account updated" });
  } catch (error) {
    console.error("admin moderators PUT error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  const auth = await requireOwnerSession(request);
  if (auth instanceof NextResponse) return auth;

  try {
    await ensureDbInit();
    const { searchParams } = new URL(request.url);
    const publicId = searchParams.get("public_id");
    const id = Number(searchParams.get("id"));
    const target = publicId
      ? await findModeratorByPublicId(publicId)
      : Number.isInteger(id) && id > 0
        ? await findModeratorById(id)
        : null;
    if (!target) {
      return NextResponse.json({ error: "Staff account not found" }, { status: 404 });
    }

    const result = await deleteModerator(target.id, auth.email);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }

    await recordSecurityEvent({
      eventType: "staff_account_deleted",
      actor: auth.email,
      role: auth.role,
      ip: getClientIp(request),
      userAgent: request.headers.get("user-agent") ?? "",
      success: true,
      target: target.public_id,
      metadata: { target_email: target.email, target_role: target.role },
    });

    return NextResponse.json({ message: "Staff account deleted" });
  } catch (error) {
    console.error("admin moderators DELETE error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
