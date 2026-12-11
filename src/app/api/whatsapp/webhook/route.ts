import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getClientIp } from "@/lib/auth";
import { rateLimit, rateLimitResponse } from "@/lib/ratelimit";
import { recordConfirmation, type ConfirmationResponse } from "@/lib/confirm";
import {
  getMetaConfig,
  getTwilioConfig,
  isDuplicateInbound,
  normalizePhone,
  recordWhatsAppMessage,
  sendWhatsAppMessage,
  verifyWebhookSignature,
  verifyTwilioSignature,
  twilioSignature,
  isWebhookVerification,
} from "@/lib/whatsapp";

/**
 * Inbound WhatsApp webhook, shared by both providers — a single URL to
 * configure in either console:
 *
 *   GET  — Meta's verification handshake (hub.mode / hub.verify_token / hub.challenge)
 *   POST — consignee replies, matched against the shipment we messaged,
 *          recorded as a customer confirmation, and answered in-thread.
 *
 * The provider is detected from the request itself (`x-twilio-signature`
 * ⇒ Twilio, otherwise Meta) and every POST must carry that provider's valid
 * signature, so nobody can forge confirmations or raise fake exceptions by
 * calling this URL directly.
 */

export async function GET(request: NextRequest) {
  const config = getMetaConfig();
  if (!config) {
    // Twilio performs no verification handshake — nothing to answer.
    if (getTwilioConfig()) {
      return new Response("ok", {
        status: 200,
        headers: { "Content-Type": "text/plain" },
      });
    }
    return new Response("WhatsApp is not configured.", { status: 503 });
  }

  const challenge = isWebhookVerification(request.nextUrl.searchParams, config.verifyToken);
  if (challenge === null) {
    return new Response("Verification token mismatch.", { status: 403 });
  }
  // Meta expects the challenge echoed back verbatim as plain text.
  return new Response(challenge, { status: 200, headers: { "Content-Type": "text/plain" } });
}

export async function POST(request: NextRequest) {
  const twilioSignature = request.headers.get("x-twilio-signature");
  if (twilioSignature) return handleTwilio(request, twilioSignature);
  return handleMeta(request);
}

/* ---------------------------------- Meta ---------------------------------- */

async function handleMeta(request: NextRequest) {
  const config = getMetaConfig();
  if (!config) {
    return Response.json({ error: "WhatsApp is not configured." }, { status: 503 });
  }

  // Meta signs every webhook body — verify against the raw bytes, never a
  // re-serialised object (signature breaks and the payload could be altered).
  const rawBody = await request.text();
  if (config.appSecret) {
    const signature = request.headers.get("x-hub-signature-256");
    if (!verifyWebhookSignature(rawBody, signature, config.appSecret)) {
      return Response.json({ error: "Invalid signature." }, { status: 401 });
    }
  } else {
    console.warn(
      "[whatsapp] WHATSAPP_APP_SECRET is not set — webhook signature is unverified. " +
        "Set it so confirmations cannot be forged."
    );
  }

  // Meta retries until it gets a 2xx, so never let one client stall us.
  const limit = rateLimit(`wa-webhook:${getClientIp(request)}`, 240, 60 * 1000);
  if (!limit.ok) return rateLimitResponse(limit);

  const payload = JSON.parse(rawBody || "{}") as WebhookPayload;
  if (payload.object !== "whatsapp") {
    return Response.json({ ok: true, ignored: true });
  }

  const ip = getClientIp(request);
  const handled: number[] = [];
  for (const message of collectMessages(payload)) {
    try {
      const processed = await handleMessage(message, ip);
      if (processed) handled.push(processed);
    } catch (error) {
      console.error("[whatsapp] failed to process inbound message", error);
      // Signal Meta to retry this delivery rather than dropping it.
      return Response.json({ error: "Processing failed." }, { status: 500 });
    }
  }

  // Always 200 for anything we could not interpret — Meta must not retry
  // statuses, echoes or unknown message types forever.
  return Response.json({ ok: true, handled: handled.length });
}

/* --------------------------------- Twilio --------------------------------- */

/**
 * URLs Twilio may have signed. The request's own URL is only correct when the
 * app is reached directly — behind Render's proxy `request.url` resolves to
 * the container bind address (`https://0.0.0.0:10000/...`) while Twilio signed
 * the public hostname, so every plausible public spelling of this path is
 * accepted. All candidates are derived from the request itself (or Render's
 * own `RENDER_EXTERNAL_HOSTNAME`), never from user input, and a match still
 * requires a signature made with the account's Auth Token.
 */
function signatureCandidates(request: NextRequest): string[] {
  const path = request.nextUrl.pathname;
  const urls = new Set<string>([request.url]);

  const host =
    request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (host) {
    const protos = (request.headers.get("x-forwarded-proto") ?? "")
      .split(",")
      .map((p) => p.trim())
      .filter(Boolean);
    for (const proto of protos.length ? protos : ["https", "http"]) {
      urls.add(`${proto}://${host}${path}`);
    }
  }

  const renderHost = process.env.RENDER_EXTERNAL_HOSTNAME;
  if (renderHost) urls.add(`https://${renderHost}${path}`);

  const base = process.env.WEBHOOK_BASE_URL?.trim().replace(/\/+$/, "");
  if (base) urls.add(`${base}${path}`);

  return [...urls];
}

async function handleTwilio(request: NextRequest, signature: string) {
  const config = getTwilioConfig();
  if (!config) {
    return Response.json(
      { error: "Twilio is not configured." },
      { status: 503 }
    );
  }

  // Twilio sends application/x-www-form-urlencoded; the signature covers the
  // exact URL plus every field, so parse but never re-serialise.
  const rawBody = await request.text();
  const params = Object.fromEntries(
    new URLSearchParams(rawBody)
  ) as Record<string, string>;

  const candidates = signatureCandidates(request);
  if (
    !candidates.some((url) =>
      verifyTwilioSignature(signature, config.authToken, url, params)
    )
  ) {
    // Neither value is secret (both are HMACs over public form data) — this
    // shows which URLs were tried and what each should have produced.
    console.warn("[whatsapp] twilio signature mismatch", {
      candidates,
      expected: candidates.map((url) =>
        twilioSignature(config.authToken, url, params)
      ),
      got: signature,
    });
    return Response.json({ error: "Invalid signature." }, { status: 401 });
  }

  const limit = rateLimit(`wa-webhook:${getClientIp(request)}`, 240, 60 * 1000);
  if (!limit.ok) return rateLimitResponse(limit);

  // Delivery receipts and other status callbacks carry no From/Body.
  const from = (params.From ?? "").replace(/^whatsapp:/, "");
  if (!from) return Response.json({ ok: true, ignored: true });

  const message: InboundMessage = {
    from,
    id: params.MessageSid || undefined,
    type: "text",
    text: { body: params.Body ?? "" },
  };

  const ip = getClientIp(request);
  try {
    const processed = await handleMessage(message, ip);
    return Response.json({ ok: true, handled: processed ?? 0 });
  } catch (error) {
    console.error("[whatsapp] failed to process Twilio message", error);
    // Non-2xx makes Twilio retry rather than dropping the reply.
    return Response.json({ error: "Processing failed." }, { status: 500 });
  }
}

/* --------------------------------- Payload -------------------------------- */

interface InboundMessage {
  from: string;
  id?: string;
  type?: string;
  text?: { body?: string };
  interactive?: {
    type?: string;
    button_reply?: { id?: string; title?: string };
    list_reply?: { id?: string; title?: string };
  };
  button?: { payload?: string; text?: string };
}

interface WebhookPayload {
  object?: string;
  entry?: Array<{
    changes?: Array<{
      value?: {
        messages?: InboundMessage[];
      };
    }>;
  }>;
}

function collectMessages(payload: WebhookPayload): InboundMessage[] {
  const out: InboundMessage[] = [];
  for (const entry of payload.entry ?? []) {
    for (const change of entry.changes ?? []) {
      for (const message of change.value?.messages ?? []) {
        if (message && message.from) out.push(message);
      }
    }
  }
  return out;
}

/* ------------------------------ Reply parsing ------------------------------ */

const BUTTON_RESPONSES: Record<string, ConfirmationResponse> = {
  confirm_delivered: "DELIVERED",
  confirm_not_delivered: "NOT_DELIVERED",
  confirm_partial: "PARTIAL",
};

function parseResponse(message: InboundMessage): ConfirmationResponse | null {
  const buttonId =
    message.interactive?.button_reply?.id ??
    message.interactive?.list_reply?.id ??
    message.button?.payload;
  if (buttonId && BUTTON_RESPONSES[buttonId]) return BUTTON_RESPONSES[buttonId];

  const raw = (
    message.text?.body ??
    message.interactive?.button_reply?.title ??
    message.interactive?.list_reply?.title ??
    ""
  )
    .trim()
    .toLowerCase()
    .replace(/[.!,]/g, "");

  if (/^(1|yes|y|received|receive|got it|delivered|confirm|confirmed|done|ok)$/.test(raw)) {
    return "DELIVERED";
  }
  if (
    /^(2|no|n|not received|not received it|didnt receive|didnt|undelivered|missing)$/.test(raw)
  ) {
    return "NOT_DELIVERED";
  }
  if (/^(3|partial|partially|wrong|wrong item|damaged|some items)$/.test(raw)) {
    return "PARTIAL";
  }
  return null;
}

/** Help text repeated whenever we cannot map a reply to an answer. */
const HELP_TEXT =
  "Sorry, I didn't catch that. Reply with 1 (received), 2 (not received) or 3 (partial).";

/* --------------------------- Shipment resolution --------------------------- */

/**
 * The reply belongs to the conversation we opened: match on the exact
 * normalised number we sent to. Fall back to matching the consignee on record
 * so a customer who messages us first still gets an answer.
 */
async function resolveShipment(phone: string) {
  const lastOutbound = await prisma.whatsAppMessage.findFirst({
    where: { phone, direction: "OUTBOUND", shipmentId: { not: null } },
    orderBy: { createdAt: "desc" },
    select: { shipmentId: true },
  });
  if (lastOutbound?.shipmentId) {
    const shipment = await prisma.shipment.findUnique({
      where: { id: lastOutbound.shipmentId },
      select: { id: true, trackingId: true, status: true, consigneePhone: true, consigneeName: true },
    });
    if (shipment) return shipment;
  }

  // Fallback: tolerant match against the stored consignee number.
  const suffix = phone.replace(/\D/g, "").slice(-10);
  if (suffix.length < 10) return null;
  const candidates = await prisma.shipment.findMany({
    where: { consigneePhone: { contains: suffix } },
    orderBy: { createdAt: "desc" },
    take: 25,
    select: { id: true, trackingId: true, status: true, consigneePhone: true, consigneeName: true },
  });
  return (
    candidates.find(
      (s) => s.consigneePhone.replace(/\D/g, "").slice(-10) === suffix
    ) ?? null
  );
}

/* -------------------------------- Handling -------------------------------- */

async function handleMessage(
  message: InboundMessage,
  ip: string
): Promise<number | null> {
  const phone = normalizePhone(message.from);
  if (!phone) return null;

  const body =
    message.text?.body ??
    message.interactive?.button_reply?.title ??
    message.interactive?.list_reply?.title ??
    message.button?.text ??
    "";
  const metaMessageId = message.id ?? null;

  // Meta redelivers until it sees a 200 — record once, reply once.
  if (metaMessageId && (await isDuplicateInbound(metaMessageId))) return null;

  const shipment = await resolveShipment(phone);
  const response = parseResponse(message);

  await recordWhatsAppMessage({
    shipmentId: shipment?.id ?? null,
    phone,
    direction: "INBOUND",
    kind: message.interactive ? "REPLY" : message.type ?? "TEXT",
    body: body || "(empty)",
    metaMessageId,
    response: response ?? null,
  });

  if (!shipment) {
    await reply(
      phone,
      null,
      "Hello — this is Blue Dart support. We couldn't find an active delivery for this number. Please share your tracking ID."
    );
    return 1;
  }

  if (!response) {
    await reply(phone, shipment.id, HELP_TEXT);
    return 1;
  }

  const outcome = await recordConfirmation({
    shipment,
    response,
    comment: body || null,
    channel: "WHATSAPP",
    ip,
  });

  await reply(
    phone,
    shipment.id,
    `${outcome.message}\n\n` +
      `Tracking ${shipment.trackingId} · recorded status: ${shipment.status.replace(/_/g, " ").toLowerCase()}`
  );

  return 1;
}

/** Send a reply and store it so the ops console shows the full thread. */
async function reply(phone: string, shipmentId: string | null, text: string) {
  const result = await sendWhatsAppMessage(phone, { text, purpose: "reply" });
  if (result.ok) {
    await recordWhatsAppMessage({
      shipmentId,
      phone,
      direction: "OUTBOUND",
      kind: "TEXT",
      body: text,
      metaMessageId: result.messageId ?? null,
    });
  }
}
