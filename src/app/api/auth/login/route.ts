import type { NextRequest } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { createAdminSession, getClientIp } from "@/lib/auth";
import { rateLimit, rateLimitResponse } from "@/lib/ratelimit";
import { loginSchema } from "@/lib/schemas";
import { logAudit } from "@/lib/audit";

export async function POST(request: NextRequest) {
  const ip = getClientIp(request);

  // Brute-force protection: 5 attempts / 5 minutes per IP.
  const limit = rateLimit(`admin-login:${ip}`, 5, 5 * 60 * 1000);
  if (!limit.ok) return rateLimitResponse(limit);

  const body = await request.json().catch(() => null);
  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "Invalid request body." }, { status: 400 });
  }

  const { username, password } = parsed.data;
  const user = await prisma.user.findUnique({ where: { username } });

  const valid =
    user && user.active && (await bcrypt.compare(password, user.passwordHash));

  if (!valid) {
    await logAudit({
      action: "LOGIN_FAILED",
      entity: "User",
      entityId: user?.id ?? username,
      ip,
    });
    return Response.json(
      { error: "Incorrect username or password." },
      { status: 401 }
    );
  }

  await createAdminSession(user.id, {
    ip,
    userAgent: request.headers.get("user-agent") ?? undefined,
  });

  await logAudit({
    actorId: user.id,
    action: "LOGIN",
    entity: "User",
    entityId: user.id,
    ip,
  });

  return Response.json({
    ok: true,
    user: { displayName: user.displayName, role: user.role },
  });
}
