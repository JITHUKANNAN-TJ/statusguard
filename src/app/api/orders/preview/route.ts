import type { NextRequest } from "next/server";
import { getClientIp } from "@/lib/auth";
import { rateLimit, rateLimitResponse } from "@/lib/ratelimit";
import { orderInputSchema } from "@/lib/schemas";
import { previewOrder, OrderError } from "@/lib/orders";

/**
 * Pre-flight risk preview: the storefront calls this before checkout so the
 * customer sees address, PIN, lane and handling risks while they are still
 * fixable — the same assessment the server records on the order.
 */
export async function POST(request: NextRequest) {
  const ip = getClientIp(request);
  const limit = rateLimit(`order-preview:${ip}`, 40, 5 * 60 * 1000);
  if (!limit.ok) return rateLimitResponse(limit);

  const body = await request.json().catch(() => null);
  const parsed = orderInputSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: "Complete the delivery details to run the check.", issues: parsed.error.issues },
      { status: 400 }
    );
  }

  try {
    const preview = await previewOrder(parsed.data);
    return Response.json({
      ok: true,
      risk: preview.risk,
      totalCents: preview.totalCents,
      etaDays: preview.city.etaDays,
      city: preview.city.name,
      rider: { name: preview.rider.name, employeeId: preview.rider.employeeId },
    });
  } catch (error) {
    if (error instanceof OrderError) {
      return Response.json({ error: error.message }, { status: error.status });
    }
    console.error("[orders] preview failed", error);
    return Response.json(
      { error: "Could not run the pre-flight check." },
      { status: 500 }
    );
  }
}
