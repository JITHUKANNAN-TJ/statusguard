import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getRiderSession, getClientIp } from "@/lib/auth";
import { rateLimit, rateLimitResponse } from "@/lib/ratelimit";
import { statusEventSchema } from "@/lib/schemas";
import { validateStatusUpdate } from "@/lib/pipeline";
import { logAudit } from "@/lib/audit";
import { publish } from "@/lib/events";
import { syncOrderAfterRiderScan } from "@/lib/orders";
import type { ExceptionType } from "@/generated/prisma/enums";

/** Map failed pipeline checks to exception categories. */
function exceptionTypeFor(checkIds: string[]): ExceptionType {
  if (checkIds.includes("geofence")) return "OUT_OF_GEOFENCE";
  if (checkIds.includes("timestamp") || checkIds.includes("duplicate"))
    return "TIMESTAMP_ANOMALY";
  if (checkIds.includes("velocity")) return "IMPOSSIBLE_VELOCITY";
  if (checkIds.includes("pod")) return "MISSING_POD";
  return "SUSPICIOUS_PATTERN";
}

export async function POST(request: NextRequest) {
  const ip = getClientIp(request);

  const rider = await getRiderSession();
  if (!rider) {
    return Response.json({ error: "Not authenticated." }, { status: 401 });
  }

  const limit = rateLimit(`status:${rider.id}`, 30, 60 * 1000);
  if (!limit.ok) return rateLimitResponse(limit);

  const body = await request.json().catch(() => null);
  const parsed = statusEventSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: "Invalid status update payload.", issues: parsed.error.issues },
      { status: 400 }
    );
  }
  const input = parsed.data;

  const shipment = await prisma.shipment.findUnique({
    where: { id: input.shipmentId },
  });
  if (!shipment) {
    return Response.json({ error: "Shipment not found." }, { status: 404 });
  }
  if (shipment.assignedRiderId && shipment.assignedRiderId !== rider.id) {
    await logAudit({
      action: "STATUS_UPDATE_FORBIDDEN",
      entity: "Shipment",
      entityId: shipment.id,
      ip,
    });
    return Response.json(
      { error: "This shipment is not assigned to you." },
      { status: 403 }
    );
  }

  const previousEvent = await prisma.statusEvent.findFirst({
    where: { shipmentId: shipment.id, verdict: "ACCEPTED" },
    orderBy: { timestamp: "desc" },
    select: { latitude: true, longitude: true, timestamp: true },
  });

  const result = validateStatusUpdate({
    type: input.type,
    latitude: input.latitude,
    longitude: input.longitude,
    timestamp: input.timestamp,
    deviceFingerprint: input.deviceFingerprint,
    enrolledFingerprint: rider.deviceFingerprint,
    shipmentLatitude: shipment.latitude,
    shipmentLongitude: shipment.longitude,
    previousEvent: previousEvent
      ? {
          latitude: previousEvent.latitude,
          longitude: previousEvent.longitude,
          timestamp: previousEvent.timestamp.toISOString(),
        }
      : null,
    hasPhoto: input.hasPhoto || Boolean(input.photoUrl),
    otp: input.otp,
    expectedOtp: shipment.otp,
    otpVerified: shipment.otpVerified,
  });

  const failedChecks = result.checks.filter((c) => !c.passed).map((c) => c.id);

  // Persist the attempted event regardless of verdict — full audit trail.
  const event = await prisma.statusEvent.create({
    data: {
      shipmentId: shipment.id,
      riderId: rider.id,
      type: input.type,
      latitude: input.latitude,
      longitude: input.longitude,
      distanceMeters: Math.round(result.distanceMeters),
      timestamp: new Date(input.timestamp),
      deviceFingerprint: input.deviceFingerprint ?? null,
      photoUrl: input.photoUrl ?? null,
      notes: input.notes ?? null,
      anomalyScore: result.anomalyScore,
      verdict: result.verdict,
      reason: result.reason,
    },
  });

  // Accepted updates are applied to the shipment; others are held.
  if (result.verdict === "ACCEPTED") {
    await prisma.shipment.update({
      where: { id: shipment.id },
      data: {
        status: input.type === "OUT_FOR_DELIVERY" ? "OUT_FOR_DELIVERY" : input.type,
        otpVerified: input.otp && input.otp === shipment.otp ? true : shipment.otpVerified,
      },
    });
  } else {
    const severity =
      result.verdict === "BLOCKED"
        ? Math.max(70, result.anomalyScore)
        : Math.max(40, Math.min(69, result.anomalyScore));

    const raised = await prisma.exception.create({
      data: {
        type: exceptionTypeFor(failedChecks),
        severity,
        detail: result.reason,
        shipmentId: shipment.id,
        statusEventId: event.id,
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

  // Dynamic reliability scoring — every verdict nudges the associate's
  // standing score (accepted scans build trust, held/blocked scans erode it).
  const scoreDelta =
    result.verdict === "ACCEPTED" ? 1 : result.verdict === "REVIEW" ? -2 : -7;
  const reliabilityScore = Math.max(
    0,
    Math.min(100, rider.reliabilityScore + scoreDelta)
  );
  if (reliabilityScore !== rider.reliabilityScore) {
    await prisma.rider.update({
      where: { id: rider.id },
      data: { reliabilityScore },
    });
  }

  // Marketplace chain: keep the order status and timeline in step with the
  // validated last-mile scan. Legacy shipments are simply ignored.
  try {
    await syncOrderAfterRiderScan(
      shipment.id,
      input.type,
      result.verdict,
      result.reason
    );
  } catch (error) {
    console.error("[orders] rider sync failed", error);
  }

  publish({
    kind: "status",
    id: event.id,
    trackingId: shipment.trackingId,
    type: input.type,
    verdict: result.verdict,
    anomalyScore: result.anomalyScore,
    riderName: rider.name,
    at: new Date().toISOString(),
  });

  await logAudit({
    actorId: undefined,
    action: `STATUS_${result.verdict}`,
    entity: "StatusEvent",
    entityId: event.id,
    after: {
      shipment: shipment.trackingId,
      type: input.type,
      verdict: result.verdict,
      score: result.anomalyScore,
    },
    ip,
  });

  return Response.json({
    ok: true,
    verdict: result.verdict,
    anomalyScore: result.anomalyScore,
    distanceMeters: Math.round(result.distanceMeters),
    checks: result.checks,
    reason: result.reason,
    applied: result.verdict === "ACCEPTED",
    eventId: event.id,
    reliabilityScore,
  });
}
