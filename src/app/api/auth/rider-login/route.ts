import type { NextRequest } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { createRiderSession, getClientIp } from "@/lib/auth";
import { rateLimit, rateLimitResponse } from "@/lib/ratelimit";
import { riderLoginSchema } from "@/lib/schemas";
import { logAudit } from "@/lib/audit";

export async function POST(request: NextRequest) {
  const ip = getClientIp(request);

  const limit = rateLimit(`rider-login:${ip}`, 5, 5 * 60 * 1000);
  if (!limit.ok) return rateLimitResponse(limit);

  const body = await request.json().catch(() => null);
  const parsed = riderLoginSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "Invalid request body." }, { status: 400 });
  }

  const { employeeId, pin } = parsed.data;
  const rider = await prisma.rider.findUnique({
    where: { employeeId },
  });

  const valid = rider && rider.active && (await bcrypt.compare(pin, rider.pinHash));

  if (!valid) {
    await logAudit({
      action: "RIDER_LOGIN_FAILED",
      entity: "Rider",
      entityId: employeeId,
      ip,
    });
    return Response.json(
      { error: "Incorrect employee ID or PIN." },
      { status: 401 }
    );
  }

  await createRiderSession(rider.id);

  await logAudit({
    action: "RIDER_LOGIN",
    entity: "Rider",
    entityId: rider.id,
    ip,
  });

  return Response.json({
    ok: true,
    rider: { id: rider.id, employeeId: rider.employeeId, name: rider.name },
  });
}
