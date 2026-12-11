import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { prisma } from "./prisma";

/**
 * Meta WhatsApp Cloud API integration.
 *
 * The ops console sends the confirmation prompt to the consignee's phone and
 * the public webhook (`/api/whatsapp/webhook`) receives their reply. This
 * module owns configuration, phone normalisation, transport and webhook
 * signature verification — the routes own auth, validation and business rules.
 *
 * Everything is env-driven; when `WHATSAPP_TOKEN` / `WHATSAPP_PHONE_NUMBER_ID`
 * are absent the feature reports itself as unconfigured and the web chatbot at
 * `/confirm/[trackingId]` remains the primary channel.
 */

const GRAPH_API_VERSION = "v22.0";
const REQUEST_TIMEOUT_MS = 15_000;

export interface WhatsAppConfig {
  token: string;
  phoneNumberId: string;
  verifyToken: string;
  appSecret: string;
  templateName?: string;
}

export function getWhatsAppConfig(): WhatsAppConfig | null {
  const token = process.env.WHATSAPP_TOKEN?.trim();
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
  if (!token || !phoneNumberId) return null;

  return {
    token,
    phoneNumberId,
    verifyToken: process.env.WHATSAPP_VERIFY_TOKEN?.trim() ?? "",
    appSecret: process.env.WHATSAPP_APP_SECRET?.trim() ?? "",
    templateName: process.env.WHATSAPP_TEMPLATE_NAME?.trim() || undefined,
  };
}

export function isWhatsAppConfigured(): boolean {
  return getWhatsAppConfig() !== null;
}

/* ------------------------------- Phone handling ---------------------------- */

/** `+91 98400 11101` → `+919840011101`, or null when unusable. */
export function normalizePhone(raw: string): string | null {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return null;
  const digits = trimmed.replace(/\D/g, "");
  if (digits.length < 10 || digits.length > 15) return null;
  return `+${digits}`;
}

/** Last 10 digits — tolerant match for the many ways seed data formats numbers. */
export function phoneKey(raw: string): string {
  return (raw ?? "").replace(/\D/g, "").slice(-10);
}

/* -------------------------------- Transport -------------------------------- */

export interface SendResult {
  ok: boolean;
  /** Which payload actually made it: interactive | text | template */
  mode?: "interactive" | "text" | "template";
  messageId?: string;
  error?: string;
  /** Meta error code when the API rejected the message. */
  code?: number;
}

interface GraphError {
  error?: { message?: string; code?: number; type?: string };
  messages?: Array<{ id?: string }>;
}

async function graphPost(
  config: WhatsAppConfig,
  payload: Record<string, unknown>
): Promise<GraphError & { status: number }> {
  const res = await fetch(
    `https://graph.facebook.com/${GRAPH_API_VERSION}/${config.phoneNumberId}/messages`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      cache: "no-store",
    }
  );

  const json = (await res.json().catch(() => ({}))) as GraphError;
  return { ...json, status: res.status };
}

function failure(result: GraphError): SendResult {
  return {
    ok: false,
    error: result.error?.message ?? "WhatsApp API rejected the message.",
    code: result.error?.code,
  };
}

export interface InteractiveButton {
  id: string;
  title: string; // max 20 characters per Meta's spec
}

/** Send a message, preferring interactive buttons and degrading gracefully. */
export async function sendWhatsAppMessage(
  to: string,
  content: {
    text: string;
    buttons?: InteractiveButton[];
    templateParam?: string;
  }
): Promise<SendResult> {
  const config = getWhatsAppConfig();
  if (!config) {
    return { ok: false, error: "WhatsApp is not configured." };
  }

  const base = { messaging_product: "whatsapp", recipient_type: "individual", to };

  // 1. Interactive quick-reply buttons — the nicest experience, but only
  //    deliverable while the 24h conversation window is open (test numbers
  //    in development mode always qualify).
  if (content.buttons?.length) {
    try {
      const res = await graphPost(config, {
        ...base,
        type: "interactive",
        interactive: {
          type: "button",
          body: { text: content.text },
          action: {
            buttons: content.buttons.map((b) => ({
              type: "reply",
              reply: { id: b.id, title: b.title.slice(0, 20) },
            })),
          },
        },
      });
      if (res.status < 300) {
        return { ok: true, mode: "interactive", messageId: res.messages?.[0]?.id };
      }
      // fall through to plain text below
    } catch {
      // network problem — plain text will likely fail too, but try anyway
    }
  }

  // 2. Plain text (supports the "reply 1 / 2 / 3" fallback).
  try {
    const res = await graphPost(config, {
      ...base,
      type: "text",
      text: { preview_url: false, body: content.text },
    });
    if (res.status < 300) {
      return { ok: true, mode: "text", messageId: res.messages?.[0]?.id };
    }
    if (content.templateParam && config.templateName) {
      // 3. Approved template — required to re-open a closed conversation.
      const templateRes = await graphPost(config, {
        ...base,
        type: "template",
        template: {
          name: config.templateName,
          language: { code: "en" },
          components: [
            {
              type: "body",
              parameters: [{ type: "text", text: content.templateParam }],
            },
          ],
        },
      });
      if (templateRes.status < 300) {
        return {
          ok: true,
          mode: "template",
          messageId: templateRes.messages?.[0]?.id,
        };
      }
      return failure(templateRes);
    }
    return failure(res);
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error && error.name === "TimeoutError"
          ? "WhatsApp API timed out."
          : "Could not reach the WhatsApp API.",
    };
  }
}

/* --------------------------- Webhook verification -------------------------- */

/**
 * Meta signs every webhook POST with
 * `x-hub-signature-256: sha256=<hmac(appSecret, rawBody)>`.
 * We always verify against the raw body, never a re-serialised object.
 */
export function verifyWebhookSignature(
  rawBody: string,
  header: string | null,
  appSecret: string
): boolean {
  if (!header || !appSecret) return false;
  const [algo, digest] = header.split("=", 2);
  if (algo !== "sha256" || !digest) return false;

  const expected = createHmac("sha256", appSecret)
    .update(rawBody, "utf8")
    .digest("hex");

  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(digest, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Meta's webhook verification handshake (GET ?hub.mode=…&hub.verify_token=…). */
export function isWebhookVerification(
  searchParams: URLSearchParams,
  verifyToken: string
): string | null {
  if (searchParams.get("hub.mode") !== "subscribe") return null;
  if (searchParams.get("hub.verify_token") !== verifyToken) return null;
  return searchParams.get("hub.challenge");
}

/* ------------------------------ Persistence -------------------------------- */

export async function recordWhatsAppMessage(entry: {
  shipmentId?: string | null;
  phone: string;
  direction: "OUTBOUND" | "INBOUND";
  kind: string;
  body: string;
  metaMessageId?: string | null;
  response?: string | null;
}): Promise<void> {
  try {
    await prisma.whatsAppMessage.create({
      data: {
        shipmentId: entry.shipmentId ?? null,
        phone: entry.phone,
        direction: entry.direction,
        kind: entry.kind,
        body: entry.body,
        metaMessageId: entry.metaMessageId ?? null,
        response: entry.response ?? null,
      },
    });
  } catch (error) {
    console.error("[whatsapp] failed to record message", error);
  }
}

/** Drop webhook redeliveries — Meta retries until it gets a 200. */
export async function isDuplicateInbound(metaMessageId: string): Promise<boolean> {
  if (!metaMessageId) return false;
  const existing = await prisma.whatsAppMessage.findFirst({
    where: { metaMessageId, direction: "INBOUND" },
    select: { id: true },
  });
  return existing !== null;
}
