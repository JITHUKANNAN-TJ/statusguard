import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAdminSession, getClientIp } from "@/lib/auth";
import { rateLimit, rateLimitResponse } from "@/lib/ratelimit";
import { whatsappSendSchema } from "@/lib/schemas";
import { logAudit } from "@/lib/audit";
import {
  getProvider,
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
          "WhatsApp is not configured. Set TWILIO_ACCOUNT_SID + TWILIO_AUTH_TOKEN (Twilio) " +
          "or WHATSAPP_TOKEN + WHATSAPP_PHONE_NUMBER_ID (Meta) in the Render environment.",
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
  const provider = getProvider();
  const interactive = provider === "meta";
  const prompt =
    `Hi ${firstName}! 👋 This is Blue Dart support.\n\n` +
    `Your package ${shipment.trackingId} was marked ${shipment.status.replace(/_/g, " ").toLowerCase()}.\n\n` +
    `Did you actually receive it?\n` +
    `1️⃣ Yes, I received it\n` +
    `2️⃣ No, I didn't receive it\n` +
    `3️⃣ Partially / wrong item\n\n` +
    (interactive
      ? "Reply 1, 2 or 3 — or tap a button below."
      : "Reply with 1, 2 or 3.");

  const buttons: InteractiveButton[] = [
    { id: "confirm_delivered", title: "✅ Yes, received it" },
    { id: "confirm_not_delivered", title: "❌ No, I didn't" },
    { id: "confirm_partial", title: "⚠️ Partial/wrong" },
  ];

  const result = await sendWhatsAppMessage(to, {
    text: prompt,
    buttons: interactive ? buttons : undefined,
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
    kind:
      result.mode === "interactive"
        ? "INTERACTIVE"
        : result.mode === "template"
          ? "TEMPLATE"
          : "TEXT",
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
    provider,
    mode: result.mode,
    phone: to,
    messageId: result.messageId ?? null,
  });
}

/** Turn provider error codes into an actionable next step. */
function hintFor(code: number | undefined, message: string): string {
  const text = message.toLowerCase();

  // Twilio
  if (code === 21654 || text.includes("contentsid required")) {
    return "Twilio trial accounts cannot send free-form text. Set TWILIO_CONTENT_SID to one of the trial template SIDs (see docs/WHATSAPP.md) so the message goes out as an approved template.";
  }
  if (
    code === 572002 ||
    code === 572003 ||
    text.includes("verified recipient") ||
    text.includes("trial phone number")
  ) {
    return "Twilio assigns a trial number per verified recipient, so the From number (WHATSAPP_FROM) must be the WhatsApp-enabled number shown in Console → Messaging → Try WhatsApp, and the recipient must be verified (or joined the sandbox). Check that page, then retry.";
  }
  if (code === 63016) {
    return "The message was sent outside WhatsApp's 24-hour window — ask the recipient to send any message to the Twilio number first, then retry.";
  }
  if (code === 21655 || text.includes("contentsid is invalid")) {
    return "TWILIO_CONTENT_SID is not a valid template on this account. Copy an HX… SID from the Twilio console's trial template list.";
  }
  if (code === 21610 || text.includes("opt out") || text.includes("opted out")) {
    return "The recipient has opted out (sent STOP). They must send a new message to the sandbox number before you can message them again.";
  }
  if (code === 63024 || text.includes("session") || text.includes("24 hour")) {
    return "The 24-hour WhatsApp session has expired — ask the recipient to send any message to the sandbox number first, then retry.";
  }
  if (code === 21211 || code === 21614 || text.includes("not a valid")) {
    return "The destination number is not a valid WhatsApp number. In the Twilio sandbox the recipient must first join by messaging the sandbox number.";
  }
  if (code === 20404 || text.includes("account") || text.includes("authenticate")) {
    return "Twilio rejected the credentials — check TWILIO_ACCOUNT_SID and TWILIO_AUTH_TOKEN.";
  }

  // Meta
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
