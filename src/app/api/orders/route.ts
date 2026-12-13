import type { NextRequest } from "next/server";
import { getClientIp } from "@/lib/auth";
import { rateLimit, rateLimitResponse } from "@/lib/ratelimit";
import { orderInputSchema } from "@/lib/schemas";
import { placeOrder, OrderError } from "@/lib/orders";

/** Public storefront checkout: creates the supplier → hub → rider chain. */
export async function POST(request: NextRequest) {
  const ip = getClientIp(request);
  const limit = rateLimit(`orders:${ip}`, 8, 10 * 60 * 1000);
  if (!limit.ok) return rateLimitResponse(limit);

  const body = await request.json().catch(() => null);
  const parsed = orderInputSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: "Check the delivery details and try again.", issues: parsed.error.issues },
      { status: 400 }
    );
  }

  try {
    const result = await placeOrder(parsed.data);
    return Response.json({ ok: true, ...result }, { status: 201 });
  } catch (error) {
    if (error instanceof OrderError) {
      return Response.json({ error: error.message }, { status: error.status });
    }
    console.error("[orders] placement failed", error);
    return Response.json(
      { error: "Could not place the order. Please try again." },
      { status: 500 }
    );
  }
}
