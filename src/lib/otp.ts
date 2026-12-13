import "server-only";

import { prisma } from "./prisma";
import {
  isWhatsAppConfigured,
  normalizePhone,
  recordWhatsAppMessage,
  sendSms,
  sendWhatsAppMessage,
} from "./whatsapp";

/**
 * Real OTP delivery for marketplace orders.
 *
 * The code lives on the shipment and is generated at checkout. When the parcel
 * is handed to the last-mile associate we try SMS first, then WhatsApp, and
 * always keep the result on the shipment so the customer tracking page can
 * show exactly what happened. The tracking page itself also reveals the OTP in
 * real time once the parcel is out for delivery, so a failed carrier message
 * never blocks a live demo.
 */

export interface OtpDeliveryResult {
  ok: boolean;
  channel: "SMS" | "WHATSAPP" | null;
  detail: string;
}

async function markFailure(shipmentId: string, detail: string) {
  await prisma.shipment.update({
    where: { id: shipmentId },
    data: { otpChannel: null, otpError: detail.slice(0, 500) },
  });
}

export async function deliverOtp(shipmentId: string): Promise<OtpDeliveryResult> {
  const shipment = await prisma.shipment.findUnique({
    where: { id: shipmentId },
    include: { order: { select: { orderNumber: true } } },
  });
  if (!shipment) {
    return { ok: false, channel: null, detail: "Shipment not found." };
  }
  if (!shipment.order) {
    return {
      ok: false,
      channel: null,
      detail: "This shipment is not linked to a marketplace order.",
    };
  }
  if (shipment.otpVerified) {
    return { ok: false, channel: null, detail: "This OTP has already been verified." };
  }

  const phone = normalizePhone(shipment.consigneePhone);
  if (!phone) {
    const detail = "The consignee phone number cannot receive an OTP.";
    await markFailure(shipment.id, detail);
    return { ok: false, channel: null, detail };
  }

  const text = `StatusGuard: your delivery OTP for ${shipment.order.orderNumber} is ${shipment.otp}. Share it with the associate only at handover.`;
  const errors: string[] = [];

  /* 1. SMS — best possession factor, works before any WhatsApp session. */
  const sms = await sendSms(phone, text);
  if (sms.ok) {
    await prisma.shipment.update({
      where: { id: shipment.id },
      data: {
        otpSentAt: new Date(),
        otpChannel: "SMS",
        otpError: null,
      },
    });
    return { ok: true, channel: "SMS", detail: `OTP sent by SMS to ${phone}.` };
  }
  errors.push(`SMS: ${sms.error ?? "failed"}`);

  /* 2. WhatsApp — free-form inside the session window, or an approved OTP
        template when one is configured. Never the generic prompt template. */
  if (isWhatsAppConfigured()) {
    const whatsapp = await sendWhatsAppMessage(phone, {
      text,
      templateParam: shipment.otp,
      contentVariables: { "1": shipment.otp },
    });
    if (whatsapp.ok) {
      await recordWhatsAppMessage({
        shipmentId: shipment.id,
        phone,
        direction: "OUTBOUND",
        kind: whatsapp.mode === "template" ? "TEMPLATE" : "TEXT",
        body: text,
        metaMessageId: whatsapp.messageId ?? null,
      });
      await prisma.shipment.update({
        where: { id: shipment.id },
        data: {
          otpSentAt: new Date(),
          otpChannel: "WHATSAPP",
          otpError: null,
        },
      });
      return {
        ok: true,
        channel: "WHATSAPP",
        detail: `OTP sent on WhatsApp to ${phone}.`,
      };
    }
    errors.push(`WhatsApp: ${whatsapp.error ?? "failed"}`);
  } else {
    errors.push("WhatsApp: not configured");
  }

  const detail = errors.join(" · ").slice(0, 480);
  await markFailure(shipment.id, detail);
  return { ok: false, channel: null, detail };
}

/** Fire-and-forget variant used by partner handover actions. */
export function queueOtpDelivery(shipmentId: string): void {
  void deliverOtp(shipmentId).catch((error) => {
    console.error("[otp] delivery failed", error);
  });
}
