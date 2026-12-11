import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { prisma } from "./prisma";

/**
 * WhatsApp transport layer, supporting two providers behind one interface:
 *
 *  - **Twilio** (`TWILIO_ACCOUNT_SID` + `WHATSAPP_FROM`) — easiest to start
 *    with: the shared sandbox needs no Meta developer app or business
 *    verification, only that the recipient has joined the sandbox.
 *  - **Meta WhatsApp Cloud API** (`WHATSAPP_TOKEN` + `WHATSAPP_PHONE_NUMBER_ID`)
 *    — the native integration with interactive reply buttons and templates.
 *
 * Twilio wins when both are configured. This module owns configuration, phone
 * normalisation, transport and signature verification — the routes own auth,
 * validation and business rules.
 *
 * Without either provider the feature reports itself as unconfigured and the
 * web chatbot at `/confirm/[trackingId]` remains the primary channel.
 */

const GRAPH_API_VERSION = "v22.0";
const REQUEST_TIMEOUT_MS = 15_000;
/** Twilio's shared WhatsApp sandbox sender; override with WHATSAPP_FROM. */
const TWILIO_DEFAULT_FROM = "whatsapp:+14155238886";

export type WhatsAppProvider = "twilio" | "meta";

export interface MetaConfig {
  token: string;
  phoneNumberId: string;
  verifyToken: string;
  appSecret: string;
  templateName?: string;
}

export interface TwilioConfig {
  accountSid: string;
  authToken: string;
  from: string;
  /**
   * Pre-approved Content Template SID. Twilio trial accounts cannot send
   * free-form text at all — the API rejects `Body` with 21654 — so when this
   * is set every outbound message goes out as that template instead.
   */
  contentSid?: string;
  /** Template for in-thread replies; falls back to `contentSid` when unset. */
  replyContentSid?: string;
}

export function getMetaConfig(): MetaConfig | null {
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

export function getTwilioConfig(): TwilioConfig | null {
  const accountSid = process.env.TWILIO_ACCOUNT_SID?.trim();
  const authToken = process.env.TWILIO_AUTH_TOKEN?.trim();
  if (!accountSid || !authToken) return null;

  const from = process.env.WHATSAPP_FROM?.trim() || TWILIO_DEFAULT_FROM;
  const contentSid = process.env.TWILIO_CONTENT_SID?.trim() || undefined;
  return {
    accountSid,
    authToken,
    from: from.startsWith("whatsapp:") ? from : `whatsapp:${from}`,
    contentSid,
    replyContentSid:
      process.env.TWILIO_REPLY_CONTENT_SID?.trim() || contentSid,
  };
}

/** Which provider is active, or null when nothing is configured. */
export function getProvider(): WhatsAppProvider | null {
  if (getTwilioConfig()) return "twilio";
  if (getMetaConfig()) return "meta";
  return null;
}

export function isWhatsAppConfigured(): boolean {
  return getProvider() !== null;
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
  /** Provider error code (Meta graph code or Twilio error code). */
  code?: number;
}

interface GraphError {
  error?: { message?: string; code?: number; type?: string };
  messages?: Array<{ id?: string }>;
}

async function graphPost(
  config: MetaConfig,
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

interface MessageContent {
  text: string;
  buttons?: InteractiveButton[];
  templateParam?: string;
  /**
   * Whether this is the initial confirmation prompt or an in-thread reply.
   * Trial accounts send both as templates, but they may use different ones —
   * see `TWILIO_CONTENT_SID` / `TWILIO_REPLY_CONTENT_SID`.
   */
  purpose?: "prompt" | "reply";
}

/**
 * Twilio Messages API.
 *
 * With `TWILIO_CONTENT_SID` configured (required on trial accounts, which
 * reject free-form text with 21654) the message is sent as that Content
 * Template. Without it — a full account inside the 24-hour session — the
 * plain `Body` path is used, so the "reply 1 / 2 / 3" prompt works verbatim.
 * Either way the webhook parses the customer's reply identically to a button
 * tap.
 */
async function sendTwilio(
  config: TwilioConfig,
  to: string,
  content: MessageContent
): Promise<SendResult> {
  const contentSid =
    content.purpose === "reply"
      ? (config.replyContentSid ?? config.contentSid)
      : config.contentSid;

  const body = new URLSearchParams({
    From: config.from,
    To: `whatsapp:${to}`,
  });
  if (contentSid) {
    // Template sends carry no Body — Twilio renders the approved text.
    body.set("ContentSid", contentSid);
  } else {
    body.set("Body", content.text);
  }

  const authorization = Buffer.from(
    `${config.accountSid}:${config.authToken}`
  ).toString("base64");

  try {
    const res = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${config.accountSid}/Messages.json`,
      {
        method: "POST",
        headers: {
          Authorization: `Basic ${authorization}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body,
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        cache: "no-store",
      }
    );

    const json = (await res.json().catch(() => ({}))) as {
      sid?: string;
      status?: string;
      code?: number;
      message?: string;
    };

    if (res.ok && json.sid) {
      return {
        ok: true,
        mode: contentSid ? "template" : "text",
        messageId: json.sid,
      };
    }
    return {
      ok: false,
      error: json.message ?? "Twilio rejected the message.",
      code: json.code,
    };
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error && error.name === "TimeoutError"
          ? "Twilio API timed out."
          : "Could not reach the Twilio API.",
    };
  }
}

/** Send a message through whichever provider is configured. */
export async function sendWhatsAppMessage(
  to: string,
  content: MessageContent
): Promise<SendResult> {
  const twilio = getTwilioConfig();
  if (twilio) return sendTwilio(twilio, to, content);

  const config = getMetaConfig();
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

/**
 * Twilio signs each webhook with
 * `X-Twilio-Signature: base64(hmac-sha1(authToken, url + sortedParams))`
 * where the params are the form fields, sorted by key and concatenated as
 * `key + value` with no delimiter. The URL must be the exact public URL the
 * console is configured to call.
 */
/**
 * The signature Twilio expects for a request: `base64(hmac-sha1(authToken,
 * url + sortedParams))`. Exposed separately from `verifyTwilioSignature` so
 * the webhook can log what it expected when verification fails.
 */
export function twilioSignature(
  authToken: string,
  url: string,
  params: Record<string, string>
): string {
  const data =
    url +
    Object.keys(params)
      .sort()
      .map((key) => `${key}${params[key]}`)
      .join("");

  return createHmac("sha1", authToken)
    .update(Buffer.from(data, "utf8"))
    .digest("base64");
}

export function verifyTwilioSignature(
  signature: string | null,
  authToken: string,
  url: string,
  params: Record<string, string>
): boolean {
  if (!signature || !authToken) return false;

  const expected = twilioSignature(authToken, url, params);

  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(signature, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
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
