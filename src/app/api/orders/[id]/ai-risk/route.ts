import type { NextRequest } from "next/server";
import { getAdminSession, getClientIp } from "@/lib/auth";
import { rateLimit, rateLimitResponse } from "@/lib/ratelimit";
import { aiRiskRequestSchema } from "@/lib/schemas";
import {
  AiRiskNotFoundError,
  analyzeOrderRisk,
} from "@/lib/ai-risk";

/**
 * AI risk proposal for a live order track (operations console only).
 *
 * Advisory: the deterministic pipeline remains the source of truth. When the
 * local Ollama model is unavailable we return the rule-based baseline with a
 * 503 so the console can still show something useful.
 */
export async function POST(
  request: NextRequest,
  ctx: { params: Promise<{ id: string }> }
) {
  const session = await getAdminSession();
  if (!session) {
    return Response.json({ error: "Not authenticated." }, { status: 401 });
  }

  const limit = rateLimit(`ai-risk:${session.user.id}`, 6, 60 * 1000);
  if (!limit.ok) return rateLimitResponse(limit);

  const body = await request.json().catch(() => ({}));
  const parsed = aiRiskRequestSchema.safeParse(body ?? {});
  if (!parsed.success) {
    return Response.json({ error: "Invalid request body." }, { status: 400 });
  }

  const { id } = await ctx.params;

  try {
    const result = await analyzeOrderRisk(id, {
      force: parsed.data.refresh === true,
      actorId: session.user.id,
      ip: getClientIp(request),
    });

    if (!result.ok) {
      const status = result.code === "invalid_output" ? 422 : 503;
      return Response.json(
        {
          ok: false,
          code: result.code,
          error: result.reason,
          baseline: result.baseline,
        },
        { status }
      );
    }

    return Response.json({
      ok: true,
      cached: result.cached,
      analysis: result.analysis,
      baseline: result.baseline,
    });
  } catch (error) {
    if (error instanceof AiRiskNotFoundError) {
      return Response.json({ error: "Order not found." }, { status: 404 });
    }
    console.error("[ai-risk] request failed", error);
    return Response.json(
      { error: "Could not analyse this order." },
      { status: 500 }
    );
  }
}
