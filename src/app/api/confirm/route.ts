import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getClientIp } from "@/lib/auth";
import { rateLimit, rateLimitResponse } from "@/lib/ratelimit";
import { confirmSchema } from "@/lib/schemas";
import { logAudit } from "@/lib/audit";
import { publish } from "@/lib/events";

/**
 * Customer confirmation endpoint (web chatbot channel).
 *
 * The consignee confirms or denies the delivery outcome. A mismatch with the
 * recorded status immediately raises a high-severity exception for review.
 */
export async function POST(request: NextRequest) {
  const ip = getClientIp(request);

  const limit = rateLimit(`confirm:${ip}`, 10, 5 * 60 * 1000);
  if (!limit.ok) return rateLimitResponse(limit);

  const body = await request.json().catch(() => null);
  const parsed = confirmSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "Invalid request body." }, { status: 400 });
  }
  const { trackingId, response, comment } = parsed.data;

  const shipment = await prisma.shipment.findUnique({ where: { trackingId } });
  if (!shipment) {
    return Response.json({ error: "Shipment not found." }, { status: 404 });
  }

  const agreed = response === "DELIVERED";
  const recorded = shipment.status;

  const confirmation = await prisma.customerConfirmation.create({
    data: {
      shipmentId: shipment.id,
      response,
      agreed,
      channel: "WEB_CHAT",
    },
  });

  // Mismatch detection: customer story vs recorded status.
  const mismatch =
    (recorded === "DELIVERED" && response === "NOT_DELIVERED") ||
    (recorded !== "DELIVERED" && response === "DELIVERED");

  if (mismatch) {
    const raised = await prisma.exception.create({
      data: {
        type: "CUSTOMER_MISMATCH",
        severity: 85,
        detail:
          recorded === "DELIVERED"
            ? `Customer denies delivery of ${trackingId}, but the system records DELIVERED.`
            : `Customer confirms delivery of ${trackingId}, but the system records ${recorded}.`,
        shipmentId: shipment.id,
      },
    });

    publish({
      kind: "exception",
      action: "raised",
      id: raised.id,
      type: raised.type,
      status: raised.status,
      severity: raised.severity,
      detail: raised.detail,
      trackingId,
      at: new Date().toISOString(),
    });
  }

  publish({
    kind: "confirmation",
    id: confirmation.id,
    trackingId,
    response,
    mismatch,
    at: new Date().toISOString(),
  });

  await logAudit({
    action: "CUSTOMER_CONFIRMATION",
    entity: "Shipment",
    entityId: shipment.id,
    after: {
      trackingId,
      response,
      recordedStatus: recorded,
      mismatch,
      ...(comment ? { comment } : {}),
    },
    ip,
  });

  return Response.json({
    ok: true,
    mismatch,
    message: mismatch
      ? "Thank you — your response has been flagged for immediate review by our team."
      : "Thank you for confirming. Your shipment status has been verified.",
  });
}
