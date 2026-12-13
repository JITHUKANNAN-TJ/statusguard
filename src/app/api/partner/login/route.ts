import type { NextRequest } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { createPartnerSession, getClientIp } from "@/lib/auth";
import { rateLimit, rateLimitResponse } from "@/lib/ratelimit";
import { partnerLoginSchema } from "@/lib/schemas";
import { logAudit } from "@/lib/audit";

/** Partner portal sign-in: supplier or intermediary hub code + PIN. */
export async function POST(request: NextRequest) {
  const ip = getClientIp(request);
  const limit = rateLimit(`partner-login:${ip}`, 8, 5 * 60 * 1000);
  if (!limit.ok) return rateLimitResponse(limit);

  const body = await request.json().catch(() => null);
  const parsed = partnerLoginSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "Invalid request body." }, { status: 400 });
  }

  const code = parsed.data.code.trim().toUpperCase();
  const partner = await prisma.chainPartner.findUnique({ where: { code } });
  const valid =
    partner?.active && (await bcrypt.compare(parsed.data.pin, partner.pinHash));

  if (!valid) {
    await logAudit({
      action: "PARTNER_LOGIN_FAILED",
      entity: "ChainPartner",
      entityId: partner?.id ?? code,
      ip,
    });
    return Response.json(
      { error: "Incorrect partner code or PIN." },
      { status: 401 }
    );
  }

  await createPartnerSession(partner.id);

  await logAudit({
    actorId: null,
    action: "PARTNER_LOGIN",
    entity: "ChainPartner",
    entityId: partner.id,
    ip,
  });

  return Response.json({
    ok: true,
    partner: {
      id: partner.id,
      code: partner.code,
      name: partner.name,
      role: partner.role,
    },
  });
}
