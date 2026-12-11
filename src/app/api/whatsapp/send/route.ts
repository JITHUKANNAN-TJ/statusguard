import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAdminSession, getClientIp } from "@/lib/auth";
import { rateLimit, rateLimitResponse } from "@/lib/ratelimit";
import { whatsappSendSchema } from "@/lib/schemas";
import { logAudit } from "@/lib/audit";
import {
  isWhatsAppConfigured,
  normalizePhone,
  recordWhatsAppMessage,
  sendWhatsAppMessage,
  type InteractiveButton,
} from "@/lib/whatsapp";

/**
 * Sends the delivery confirmation prompt to the consignee over the Meta
 * WhatsApp Cloud API. Requires an ops session — this endpoint spends the
 * business's message quota, so it is never public.
 */
export async function POST(request: NextRequest) {
  const session = await getAdminSession();
  if (!session) {
    return Response.json({ error: "Not authenticated." }, { status: 401 });
  }

  const ip = getClientIp(request);
  const limit = rateLimit(`whatsapp:${session.user.id}`, 15, 5 * 60 * 1000);
  if (!limit.ok) return rateLimitResponse(limit);

  if (!isWhatsAppConfigured()) {
    return Response.json(
      {
        error:
          "WhatsApp is not configured. Set WHATSAPP_TOKEN and WHATSAPP_PHONE_NUMBER_ID in the Render environment.",
        code: "NOT_CONFIGURED",
      },
      { status: 503 }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = whatsappSendSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "Invalid request body." }, { status: 400 });
  }

  const shipment = await prisma.shipment.findUnique({
    where: { id: parsed.data.shipmentId },
    select: {
      id: true,
      trackingId: true,
      consigneeName: true,
      consigneePhone: true,
      address: true,
      status: true,
    },
  });
  if (!shipment) {
    return Response.json({ error: "Shipment not found." }, { status: 404 });
  }

  const to = normalizePhone(parsed.data.phone ?? shipment.consigneePhone);
  if (!to) {
    return Response.json(
      {
        error: `No usable phone number for ${shipment.consigneePhone || "this consignee"}. Use international format, e.g. +919840011101.`,
        code: "BAD_PHONE",
      },
      { status: 400 }
    );
  }

  const firstName = shipment.consigneeName.split(" ")[0] || "there";
  const prompt =
    `Hi ${firstName}! 👋 This is Blue Dart support.\n\n` +
    `Your package ${shipment.trackingId} was marked ${shipment.status.replace(/_/g, " ").toLowerCase()}.\n\n` +
    `Did you actually receive it?\n` +
    `1️⃣ Yes, I received it\n` +
    `2️⃣ No, I didn't receive it\n` +
    `3️⃣ Partially / wrong item\n\n` +
    `Reply 1, 2 or 3 — or tap a button below.`;

  const buttons: InteractiveButton[] = [
    { id: "confirm_delivered", title: "✅ Yes, received it" },
    { id: "confirm_not_delivered", title: "❌ No, I didn't" },
    { id: "confirm_partial", title: "⚠️ Partial/wrong" },
  ];

  const result = await sendWhatsAppMessage(to, {
    text: prompt,
    buttons,
    templateParam: shipment.trackingId,
  });

  if (!result.ok) {
    return Response.json(
      {
        error: result.error,
        code: result.code ? String(result.code) : "SEND_FAILED",
        hint: hintFor(result.code, result.error ?? ""),
      },
      { status: 422 }
    );
  }

  await recordWhatsAppMessage({
    shipmentId: shipment.id,
    phone: to,
    direction: "OUTBOUND",
    kind: result.mode === "interactive" ? "INTERACTIVE" : "TEXT",
    body: prompt,
    metaMessageId: result.messageId ?? null,
  });

  await logAudit({
    actorId: session.user.id,
    action: "WHATSAPP_CONFIRMATION_SENT",
    entity: "Shipment",
    entityId: shipment.id,
    after: { trackingId: shipment.trackingId, phone: to, mode: result.mode },
    ip,
  });

  return Response.json({
    ok: true,
    mode: result.mode,
    phone: to,
    messageId: result.messageId ?? null,
  });
}

/** Turn Meta's opaque error codes into an actionable next step. */
function hintFor(code: number | undefined, message: string): string {
  const text = message.toLowerCase();
  if (code === 131026 || code === 131030 || code === 131047 || text.includes("template")) {
    return "The 24-hour conversation window is closed. In development mode use a registered test number, or approve a template in Meta and set WHATSAPP_TEMPLATE_NAME.";
  }
  if (
    code === 131021 ||
    code === 131049 ||
    code === 131056 ||
    code === 132000 ||
    text.includes("not allowed") ||
    text.includes("not permitted")
  ) {
    return "This recipient cannot be reached from the current app mode. While the app is in development, add the number under WhatsApp → API Setup → To, or submit the app for business verification.";
  }
  if (code === 190 || text.includes("access token") || text.includes("permission")) {
    return "The access token was rejected. Regenerate it (permanent System User token recommended) and update WHATSAPP_TOKEN.";
  }
  return "Check the message text and phone number, then retry.";
}
