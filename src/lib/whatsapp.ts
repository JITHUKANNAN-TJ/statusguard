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
 *    — the native integration with approved templates.
 *
 * Twilio wins when both are configured. This module owns configuration, phone
 * normalisation, transport and signature verification — the routes own auth,
 * validation and business rules.
 *
 * WhatsApp is used for delivery OTPs and handover notifications. Without
 * either provider the OTP is still revealed on the live tracking page.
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
  /** Approved template whose first body variable is the OTP. */
  otpTemplateName?: string;
}

export interface TwilioConfig {
  accountSid: string;
  authToken: string;
  from: string;
  /** Approved Content Template whose first variable is the OTP. */
  otpContentSid?: string;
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
    otpTemplateName: process.env.WHATSAPP_OTP_TEMPLATE?.trim() || undefined,
  };
}

export function getTwilioConfig(): TwilioConfig | null {
  const accountSid = process.env.TWILIO_ACCOUNT_SID?.trim();
  const authToken = process.env.TWILIO_AUTH_TOKEN?.trim();
  if (!accountSid || !authToken) return null;

  const from = process.env.WHATSAPP_FROM?.trim() || TWILIO_DEFAULT_FROM;
  return {
    accountSid,
    authToken,
    from: from.startsWith("whatsapp:") ? from : `whatsapp:${from}`,
    otpContentSid: process.env.TWILIO_OTP_CONTENT_SID?.trim() || undefined,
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
  /** Which payload actually made it: text | template */
  mode?: "text" | "template";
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

interface MessageContent {
  text: string;
  /** When set, an approved OTP template is sent instead of the text. */
  templateParam?: string;
  /** Content-template variables, e.g. `{ "1": "483920" }` for an OTP. */
  contentVariables?: Record<string, string>;
}

/**
 * Twilio Messages API.
 *
 * When the configured OTP template is set (required on trial accounts, which
 * reject free-form text with 21654), the message is sent as that template.
 * Without it, the plain `Body` path is used.
 */
async function sendTwilio(
  config: TwilioConfig,
  to: string,
  content: MessageContent
): Promise<SendResult> {
  // An OTP must never fall back to the generic prompt template — that would
  // send a message with no code in it. Only the dedicated OTP template (whose
  // first variable is the code) is allowed.
  const contentSid = content.templateParam ? config.otpContentSid : undefined;

  const body = new URLSearchParams({
    From: config.from,
    To: `whatsapp:${to}`,
  });
  if (contentSid) {
    // Template sends carry no Body — Twilio renders the approved text.
    body.set("ContentSid", contentSid);
    if (content.contentVariables) {
      body.set("ContentVariables", JSON.stringify(content.contentVariables));
    }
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

  // 1. Plain text (needed inside the 24-hour conversation window).
  try {
    const res = await graphPost(config, {
      ...base,
      type: "text",
      text: { preview_url: false, body: content.text },
    });
    if (res.status < 300) {
      return { ok: true, mode: "text", messageId: res.messages?.[0]?.id };
    }
    if (content.templateParam && config.otpTemplateName) {
      // 2. Approved OTP template — required on trial accounts and to
      //    re-open a closed conversation.
      const templateRes = await graphPost(config, {
        ...base,
        type: "template",
        template: {
          name: config.otpTemplateName,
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

/* ----------------------------------- SMS ---------------------------------- */

export interface SmsConfig {
  accountSid: string;
  authToken: string;
  from: string;
}

/**
 * SMS fallback for delivery OTPs. Twilio WhatsApp senders are not always
 * SMS-capable, so the SMS sender is explicit: set `TWILIO_SMS_FROM` to a
 * Twilio number (or, for a quick trial, the same number with `whatsapp:`
 * stripped). Without it, only the WhatsApp channel is attempted.
 */
export function getSmsConfig(): SmsConfig | null {
  const accountSid = process.env.TWILIO_ACCOUNT_SID?.trim();
  const authToken = process.env.TWILIO_AUTH_TOKEN?.trim();
  const configured =
    process.env.TWILIO_SMS_FROM?.trim() ||
    process.env.WHATSAPP_FROM?.trim()?.replace(/^whatsapp:/i, "").trim();
  if (!accountSid || !authToken || !configured) return null;
  const digits = configured.replace(/\D/g, "");
  if (digits.length < 8) return null;
  return { accountSid, authToken, from: `+${digits}` };
}

export async function sendSms(to: string, text: string): Promise<SendResult> {
  const config = getSmsConfig();
  if (!config) {
    return {
      ok: false,
      error:
        "SMS is not configured. Set TWILIO_SMS_FROM to a Twilio number that can send SMS.",
    };
  }

  const authorization = Buffer.from(
    `${config.accountSid}:${config.authToken}`
  ).toString("base64");
  const body = new URLSearchParams({ From: config.from, To: to, Body: text });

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
      code?: number;
      message?: string;
    };
    if (res.ok && json.sid) {
      return { ok: true, mode: "text", messageId: json.sid };
    }
    return {
      ok: false,
      error: json.message ?? "Twilio rejected the SMS.",
      code: json.code,
    };
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error && error.name === "TimeoutError"
          ? "SMS gateway timed out."
          : "Could not reach the SMS gateway.",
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
