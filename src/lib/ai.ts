import "server-only";

/**
 * Minimal Ollama client for local, privacy-preserving inference.
 *
 * The model runs on the operator's machine (or a host reachable over
 * `OLLAMA_BASE_URL`). Nothing is sent to a third party and no API key is
 * required — which is exactly why this feature degrades to the deterministic
 * rule engine when Ollama is not reachable.
 *
 * Only `server-only`: the base URL must never leak to the browser bundle.
 */

export const AI_PROMPT_VERSION = "risk-v1";

/** Default matches Ollama's out-of-the-box listen address. */
const DEFAULT_BASE_URL = "http://127.0.0.1:11434";
const DEFAULT_MODEL = "llama3.2";
const DEFAULT_TIMEOUT_MS = 60_000;
/** Keep the model resident between analyses so re-runs stay fast. */
const KEEP_ALIVE = "30m";

export interface OllamaConfig {
  baseUrl: string;
  model: string;
  timeoutMs: number;
}

export interface OllamaStatus {
  enabled: boolean;
  available: boolean;
  baseUrl: string;
  model: string;
  modelPresent: boolean;
  models: string[];
  error?: string;
}

export type AiErrorCode =
  | "disabled"
  | "offline"
  | "model_missing"
  | "timeout"
  | "http_error";

export class AiUnavailableError extends Error {
  code: AiErrorCode;
  detail?: string;

  constructor(code: AiErrorCode, message: string, detail?: string) {
    super(message);
    this.name = "AiUnavailableError";
    this.code = code;
    this.detail = detail;
  }
}

export class AiInvalidOutputError extends Error {
  raw: string;

  constructor(message: string, raw: string) {
    super(message);
    this.name = "AiInvalidOutputError";
    this.raw = raw;
  }
}

export function getOllamaConfig(): OllamaConfig {
  return {
    baseUrl: (process.env.OLLAMA_BASE_URL?.trim() || DEFAULT_BASE_URL).replace(
      /\/+$/,
      ""
    ),
    model: process.env.OLLAMA_MODEL?.trim() || DEFAULT_MODEL,
    timeoutMs: positiveInt(process.env.OLLAMA_TIMEOUT_MS, DEFAULT_TIMEOUT_MS),
  };
}

function positiveInt(raw: string | undefined, fallback: number): number {
  const value = Number(raw);
  return Number.isFinite(value) && value > 0 ? Math.round(value) : fallback;
}

/**
 * `AI_RISK_ENABLED=false` hides the feature entirely — useful on deployments
 * (e.g. Vercel) where a local Ollama instance cannot exist.
 */
export function isAiRiskEnabled(): boolean {
  const raw = process.env.AI_RISK_ENABLED?.trim().toLowerCase();
  return raw !== "false" && raw !== "0" && raw !== "off" && raw !== "no";
}

/** Ask Ollama which models are installed. Never throws. */
export async function getOllamaStatus(
  timeoutMs = 2_500
): Promise<OllamaStatus> {
  const config = getOllamaConfig();
  const base: OllamaStatus = {
    enabled: isAiRiskEnabled(),
    available: false,
    baseUrl: config.baseUrl,
    model: config.model,
    modelPresent: false,
    models: [],
  };

  if (!base.enabled) {
    return {
      ...base,
      error: "AI risk analysis is disabled (AI_RISK_ENABLED=false).",
    };
  }

  try {
    const res = await fetch(`${config.baseUrl}/api/tags`, {
      signal: AbortSignal.timeout(timeoutMs),
      cache: "no-store",
    });
    if (!res.ok) {
      return { ...base, error: `Ollama returned HTTP ${res.status}.` };
    }

    const json = (await res.json().catch(() => ({}))) as {
      models?: Array<{ name?: string; model?: string }>;
    };
    const models = (json.models ?? [])
      .map((entry) => entry.name ?? entry.model ?? "")
      .filter(Boolean);

    const wanted = config.model.toLowerCase();
    const modelPresent = models.some((name) => {
      const normalised = name.toLowerCase();
      return normalised === wanted || normalised.startsWith(`${wanted}:`);
    });

    return {
      ...base,
      available: true,
      modelPresent,
      models,
      ...(modelPresent
        ? {}
        : { error: `Model "${config.model}" is not installed. Run: ollama pull ${config.model}` }),
    };
  } catch (error) {
    const timeout = error instanceof Error && error.name === "TimeoutError";
    return {
      ...base,
      error: timeout
        ? `Ollama did not respond at ${config.baseUrl}.`
        : `Ollama is not reachable at ${config.baseUrl}.`,
    };
  }
}

export interface OllamaJsonRequest {
  system: string;
  prompt: string;
  /** JSON Schema passed to Ollama's structured-output `format`. */
  schema: Record<string, unknown>;
  timeoutMs?: number;
}

export interface OllamaJsonResult {
  data: unknown;
  raw: string;
  model: string;
  latencyMs: number;
}

/**
 * One non-streaming `/api/chat` call that asks for JSON matching `schema`.
 *
 * Newer Ollama versions accept a JSON Schema in `format`; if a server rejects
 * it, we retry once with the older `format: "json"` mode. Validation itself
 * belongs to the caller, which can ask for a repair attempt.
 */
export async function ollamaJson(
  request: OllamaJsonRequest
): Promise<OllamaJsonResult> {
  if (!isAiRiskEnabled()) {
    throw new AiUnavailableError(
      "disabled",
      "AI risk analysis is disabled (AI_RISK_ENABLED=false)."
    );
  }

  const config = getOllamaConfig();
  const started = Date.now();

  const first = await postChat(config, request, request.schema);

  let content: string;
  if (first.ok) {
    content = first.content;
  } else if (first.status === 400) {
    // A server too old for structured outputs may reject the schema.
    const fallback = await postChat(config, request, "json");
    if (!fallback.ok) throw fallback.error;
    content = fallback.content;
  } else {
    throw first.error;
  }

  let data: unknown;
  try {
    data = JSON.parse(content);
  } catch {
    throw new AiInvalidOutputError(
      "The model did not return valid JSON.",
      content
    );
  }

  return {
    data,
    raw: content,
    model: config.model,
    latencyMs: Date.now() - started,
  };
}

type ChatAttempt =
  | { ok: true; content: string }
  | { ok: false; status: number; error: Error };

async function postChat(
  config: OllamaConfig,
  request: OllamaJsonRequest,
  format: Record<string, unknown> | "json"
): Promise<ChatAttempt> {
  const timeoutMs = request.timeoutMs ?? config.timeoutMs;
  let res: Response;

  try {
    res = await fetch(`${config.baseUrl}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: config.model,
        stream: false,
        format,
        keep_alive: KEEP_ALIVE,
        options: {
          temperature: 0.2,
          num_ctx: 8_192,
          num_predict: 900,
        },
        messages: [
          { role: "system", content: request.system },
          { role: "user", content: request.prompt },
        ],
      }),
      signal: AbortSignal.timeout(timeoutMs),
      cache: "no-store",
    });
  } catch (error) {
    const timeout = error instanceof Error && error.name === "TimeoutError";
    return {
      ok: false,
      status: 0,
      error: new AiUnavailableError(
        timeout ? "timeout" : "offline",
        timeout
          ? `The local model did not answer within ${Math.round(timeoutMs / 1000)} s.`
          : `Ollama is not reachable at ${config.baseUrl}.`,
        error instanceof Error ? error.message : String(error)
      ),
    };
  }

  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    let message = `Ollama returned HTTP ${res.status}.`;
    try {
      const parsed = JSON.parse(detail) as { error?: string };
      if (parsed.error) message = parsed.error;
    } catch {
      // keep the generic message
    }
    const missingModel =
      res.status === 404 && /model/i.test(message) && /not found|pull/i.test(message);

    return {
      ok: false,
      status: res.status,
      error: new AiUnavailableError(
        missingModel ? "model_missing" : "http_error",
        message,
        detail.slice(0, 500)
      ),
    };
  }

  const json = (await res.json().catch(() => ({}))) as {
    message?: { content?: string };
    error?: string;
  };

  if (json.error) {
    return {
      ok: false,
      status: res.status,
      error: new AiUnavailableError("http_error", json.error),
    };
  }

  return { ok: true, content: json.message?.content ?? "" };
}
