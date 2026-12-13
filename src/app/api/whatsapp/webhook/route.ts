import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getClientIp } from "@/lib/auth";
import { rateLimit, rateLimitResponse } from "@/lib/ratelimit";
import {
  getMetaConfig,
  getTwilioConfig,
  isDuplicateInbound,
  normalizePhone,
  recordWhatsAppMessage,
  verifyWebhookSignature,
  verifyTwilioSignature,
  twilioSignature,
  isWebhookVerification,
} from "@/lib/whatsapp";

/**
 * Inbound WhatsApp webhook, shared by both providers:
 *
 *   GET  — Meta's verification handshake (hub.mode / hub.verify_token / hub.challenge)
 *   POST — records inbound consignee messages against the shipment we last
 *          messaged, so ops sees the full delivery conversation.
 *
 * The provider is detected from the request itself (`x-twilio-signature`
 * ⇒ Twilio, otherwise Meta) and every POST must carry that provider's valid
 * signature, so nobody can forge inbound messages by calling this URL.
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
        "Set it so inbound messages cannot be forged."
    );
  }

  // Meta retries until it gets a 2xx, so never let one client stall us.
  const limit = rateLimit(`wa-webhook:${getClientIp(request)}`, 240, 60 * 1000);
  if (!limit.ok) return rateLimitResponse(limit);

  const payload = JSON.parse(rawBody || "{}") as WebhookPayload;
  if (payload.object !== "whatsapp") {
    return Response.json({ ok: true, ignored: true });
  }

  const handled: number[] = [];
  for (const message of collectMessages(payload)) {
    try {
      const processed = await handleMessage(message);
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

  try {
    const processed = await handleMessage(message);
    return Response.json({ ok: true, handled: processed ?? 0 });
  } catch (error) {
    console.error("[whatsapp] failed to process Twilio message", error);
    // Non-2xx makes Twilio retry rather than dropping the message.
    return Response.json({ error: "Processing failed." }, { status: 500 });
  }
}

/* --------------------------------- Payload -------------------------------- */

interface InboundMessage {
  from: string;
  id?: string;
  type?: string;
  text?: { body?: string };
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

/* -------------------------------- Handling -------------------------------- */

/** The message belongs to the conversation we last opened with this number. */
async function resolveShipmentId(phone: string): Promise<string | null> {
  const lastOutbound = await prisma.whatsAppMessage.findFirst({
    where: { phone, direction: "OUTBOUND", shipmentId: { not: null } },
    orderBy: { createdAt: "desc" },
    select: { shipmentId: true },
  });
  if (lastOutbound?.shipmentId) return lastOutbound.shipmentId;

  // Fallback: tolerant match against the stored consignee number.
  const suffix = phone.replace(/\D/g, "").slice(-10);
  if (suffix.length < 10) return null;
  const candidates = await prisma.shipment.findMany({
    where: { consigneePhone: { contains: suffix } },
    orderBy: { createdAt: "desc" },
    take: 25,
    select: { id: true, consigneePhone: true },
  });
  return (
    candidates.find(
      (s) => s.consigneePhone.replace(/\D/g, "").slice(-10) === suffix
    )?.id ?? null
  );
}

async function handleMessage(message: InboundMessage): Promise<number | null> {
  const phone = normalizePhone(message.from);
  if (!phone) return null;

  const body = message.text?.body ?? "";
  const metaMessageId = message.id ?? null;

  // Meta redelivers until it sees a 200 — record once.
  if (metaMessageId && (await isDuplicateInbound(metaMessageId))) return null;

  const shipmentId = await resolveShipmentId(phone);

  await recordWhatsAppMessage({
    shipmentId,
    phone,
    direction: "INBOUND",
    kind: message.type ?? "TEXT",
    body: body || "(empty)",
    metaMessageId,
  });

  return 1;
}
