import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getClientIp } from "@/lib/auth";
import { rateLimit, rateLimitResponse } from "@/lib/ratelimit";
import { deliverOtp } from "@/lib/otp";

/**
 * Public "resend my OTP" endpoint. Only available once the parcel is out for
 * delivery, and rate-limited per order so it cannot be used to spam a phone.
 */
export async function POST(
  request: NextRequest,
  ctx: { params: Promise<{ orderNumber: string }> }
) {
  const ip = getClientIp(request);
  const { orderNumber: raw } = await ctx.params;
  const orderNumber = raw.trim().toUpperCase();

  const limit = rateLimit(`otp:${orderNumber}:${ip}`, 3, 10 * 60 * 1000);
  if (!limit.ok) return rateLimitResponse(limit);

  const order = await prisma.order.findUnique({
    where: { orderNumber },
    include: {
      shipment: {
        select: {
          id: true,
          otpVerified: true,
        },
      },
    },
  });
  if (!order || !order.shipment) {
    return Response.json({ error: "Order not found." }, { status: 404 });
  }
  if (order.status === "DELIVERED" || order.shipment.otpVerified) {
    return Response.json(
      { error: "This delivery is already complete." },
      { status: 409 }
    );
  }
  if (order.status !== "OUT_FOR_DELIVERY") {
    return Response.json(
      {
        error:
          "Your OTP becomes available when the parcel leaves the last-mile hub.",
      },
      { status: 409 }
    );
  }

  const result = await deliverOtp(order.shipment.id);
  return Response.json(
    {
      ok: result.ok,
      channel: result.channel,
      detail: result.detail,
    },
    { status: result.ok ? 200 : 502 }
  );
}
