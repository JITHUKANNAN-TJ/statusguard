import "server-only";

import { prisma } from "./prisma";
import { logAudit } from "./audit";
import { publish } from "./events";

/**
 * Customer confirmation rules, shared by both channels:
 * the web chatbot (`/api/confirm`) and the WhatsApp webhook.
 *
 * A confirmation that contradicts the recorded status raises a
 * high-severity exception immediately — that is the whole point of
 * StatusGuard, so it must never be able to drift between channels.
 */

export type ConfirmationResponse = "DELIVERED" | "NOT_DELIVERED" | "PARTIAL";

export interface ConfirmationInput {
  shipment: {
    id: string;
    trackingId: string;
    status: string;
  };
  response: ConfirmationResponse;
  comment?: string | null;
  /** WEB_CHAT | WHATSAPP */
  channel: string;
  ip?: string | null;
}

export interface ConfirmationOutcome {
  mismatch: boolean;
  message: string;
}

export async function recordConfirmation(
  input: ConfirmationInput
): Promise<ConfirmationOutcome> {
  const { shipment, response, comment, channel, ip } = input;

  const agreed = response === "DELIVERED";
  const recorded = shipment.status;

  const confirmation = await prisma.customerConfirmation.create({
    data: {
      shipmentId: shipment.id,
      response,
      agreed,
      channel,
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
            ? `Customer denies delivery of ${shipment.trackingId}, but the system records DELIVERED.`
            : `Customer confirms delivery of ${shipment.trackingId}, but the system records ${recorded}.`,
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
      trackingId: shipment.trackingId,
      at: new Date().toISOString(),
    });
  }

  publish({
    kind: "confirmation",
    id: confirmation.id,
    trackingId: shipment.trackingId,
    response,
    mismatch,
    at: new Date().toISOString(),
  });

  await logAudit({
    actorId: null,
    action: "CUSTOMER_CONFIRMATION",
    entity: "Shipment",
    entityId: shipment.id,
    after: {
      trackingId: shipment.trackingId,
      channel,
      response,
      recordedStatus: recorded,
      mismatch,
      ...(comment ? { comment } : {}),
    },
    ip,
  });

  return {
    mismatch,
    message: mismatch
      ? "Thank you — your response has been flagged for immediate review by our team."
      : "Thank you for confirming. Your shipment status has been verified.",
  };
}
