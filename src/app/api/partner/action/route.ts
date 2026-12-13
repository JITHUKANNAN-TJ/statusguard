import type { NextRequest } from "next/server";
import { getClientIp, getPartnerSession } from "@/lib/auth";
import { rateLimit, rateLimitResponse } from "@/lib/ratelimit";
import { partnerActionSchema } from "@/lib/schemas";
import { advancePartnerOrder, OrderError } from "@/lib/orders";
import { logAudit } from "@/lib/audit";

/**
 * Advances one leg of the chain: supplier dispatch, hub intake or hub
 * handover to the last-mile associate.
 */
export async function POST(request: NextRequest) {
  const partner = await getPartnerSession();
  if (!partner) {
    return Response.json({ error: "Not authenticated." }, { status: 401 });
  }

  const ip = getClientIp(request);
  const limit = rateLimit(`partner-action:${partner.id}`, 30, 60 * 1000);
  if (!limit.ok) return rateLimitResponse(limit);

  const body = await request.json().catch(() => null);
  const parsed = partnerActionSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "Invalid request body." }, { status: 400 });
  }

  try {
    const result = await advancePartnerOrder(
      partner.id,
      parsed.data.orderId,
      parsed.data.action
    );

    await logAudit({
      action: `PARTNER_${parsed.data.action}`,
      entity: "Order",
      entityId: parsed.data.orderId,
      after: { partner: partner.code, status: result.status },
      ip,
    });

    return Response.json({ ok: true, ...result });
  } catch (error) {
    if (error instanceof OrderError) {
      return Response.json({ error: error.message }, { status: error.status });
    }
    console.error("[partner] action failed", error);
    return Response.json(
      { error: "Could not update the order. Please try again." },
      { status: 500 }
    );
  }
}
