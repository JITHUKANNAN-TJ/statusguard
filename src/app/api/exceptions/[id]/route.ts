import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAdminSession, getClientIp } from "@/lib/auth";
import { exceptionActionSchema } from "@/lib/schemas";
import { logAudit } from "@/lib/audit";
import { publish } from "@/lib/events";

export async function POST(
  request: NextRequest,
  ctx: { params: Promise<{ id: string }> }
) {
  const session = await getAdminSession();
  if (!session) {
    return Response.json({ error: "Not authenticated." }, { status: 401 });
  }

  const { id } = await ctx.params;
  const body = await request.json().catch(() => null);
  const parsed = exceptionActionSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "Invalid request body." }, { status: 400 });
  }

  const existing = await prisma.exception.findUnique({
    where: { id },
    include: { shipment: { select: { trackingId: true } } },
  });
  if (!existing) {
    return Response.json({ error: "Exception not found." }, { status: 404 });
  }

  const status =
    parsed.data.action === "RESOLVE"
      ? "RESOLVED"
      : parsed.data.action === "ESCALATE"
        ? "ESCALATED"
        : "OPEN";

  const updated = await prisma.exception.update({
    where: { id },
    data: {
      status,
      resolution: parsed.data.resolution ?? existing.resolution,
      assignedToId: session.user.id,
    },
  });

  await logAudit({
    actorId: session.user.id,
    action: `EXCEPTION_${parsed.data.action}`,
    entity: "Exception",
    entityId: id,
    before: { status: existing.status },
    after: { status: updated.status, resolution: updated.resolution },
    ip: getClientIp(request),
  });

  publish({
    kind: "exception",
    action: "updated",
    id: updated.id,
    type: updated.type,
    status: updated.status,
    severity: updated.severity,
    detail: updated.detail,
    trackingId: existing.shipment.trackingId,
    at: new Date().toISOString(),
  });

  return Response.json({ ok: true, exception: updated });
}
