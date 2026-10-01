import { NextRequest, NextResponse } from "next/server";
import { authenticate, ensureDbInit } from "@/lib/admin-auth";
import { getClientIp } from "@/lib/rate-limit";
import {
  listAdminPasswordRequests,
  approveAdminPasswordRequest,
  rejectAdminPasswordRequest,
} from "@/lib/auth";
import { recordSecurityEvent } from "@/lib/audit";

export const dynamic = "force-dynamic";

/**
 * Owner-only review of admin password-change requests.
 *
 * A non-owner admin may submit a request; the stored password does not change
 * until the Owner approves it here. The reviewer identity is taken from the
 * verified token, never from a header or body field. Approvals and rejections
 * are written to security_audit_log so the access log records who decided what.
 */
export async function GET(request: NextRequest) {
  const auth = await authenticate(request);
  if (auth instanceof NextResponse) return auth;
  if (auth.role !== "owner") {
    return NextResponse.json({ error: "Owner access required" }, { status: 403 });
  }

  try {
    await ensureDbInit();
    const includeHistory = request.nextUrl.searchParams.get("all") === "1";
    const requests = await listAdminPasswordRequests(!includeHistory);
    return NextResponse.json(
      { requests, count: requests.length },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("admin password requests list error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const auth = await authenticate(request);
  if (auth instanceof NextResponse) return auth;
  if (auth.role !== "owner") {
    return NextResponse.json({ error: "Owner access required" }, { status: 403 });
  }

  try {
    await ensureDbInit();
    const body = (await request.json().catch(() => ({}))) as {
      id?: unknown;
      action?: unknown;
    };

    const id = Number(body.id);
    const action = String(body.action ?? "").toUpperCase();

    if (!Number.isInteger(id) || id <= 0) {
      return NextResponse.json({ error: "A valid request id is required" }, { status: 400 });
    }
    if (action !== "APPROVE" && action !== "REJECT") {
      return NextResponse.json({ error: "Action must be APPROVE or REJECT" }, { status: 400 });
    }

    const reviewerEmail = auth.payload.email;
    const userAgent = request.headers.get("user-agent") || "";
    const ip = getClientIp(request);

    const updated =
      action === "APPROVE"
        ? await approveAdminPasswordRequest(id, reviewerEmail)
        : await rejectAdminPasswordRequest(id, reviewerEmail);

    if (!updated) {
      return NextResponse.json(
        { error: "Request is no longer actionable (already reviewed or expired)" },
        { status: 409 }
      );
    }

    // The actor is the reviewer who made the decision; the account whose password
    // changed is the target. Reading it the other way round would make the log
    // attribute the decision to the affected account.
    await recordSecurityEvent({
      eventType: action === "APPROVE" ? "admin_password_approved" : "admin_password_rejected",
      actor: reviewerEmail,
      role: "owner",
      ip,
      userAgent,
      success: true,
      reason: `${action === "APPROVE" ? "approved" : "rejected"} request_${id}`,
      target: updated.admin_email,
    });

    return NextResponse.json({ request: updated });
  } catch (error) {
    console.error("admin password request review error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}