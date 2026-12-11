import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getClientIp } from "@/lib/auth";
import { rateLimit, rateLimitResponse } from "@/lib/ratelimit";
import { confirmSchema } from "@/lib/schemas";
import { recordConfirmation } from "@/lib/confirm";

/**
 * Customer confirmation endpoint (web chatbot channel).
 *
 * The consignee confirms or denies the delivery outcome. A mismatch with the
 * recorded status immediately raises a high-severity exception for review.
 * The same rules run for the WhatsApp channel — see `src/lib/confirm.ts`.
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

  const shipment = await prisma.shipment.findUnique({
    where: { trackingId },
    select: { id: true, trackingId: true, status: true },
  });
  if (!shipment) {
    return Response.json({ error: "Shipment not found." }, { status: 404 });
  }

  const outcome = await recordConfirmation({
    shipment,
    response,
    comment,
    channel: "WEB_CHAT",
    ip,
  });

  return Response.json({
    ok: true,
    mismatch: outcome.mismatch,
    message: outcome.message,
  });
}
