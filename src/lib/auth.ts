import "server-only";

import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { prisma } from "./prisma";

const ADMIN_COOKIE = "sg_admin";
const RIDER_COOKIE = "sg_rider";
const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

function getSecret(): string {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 16) {
    throw new Error("SESSION_SECRET must be set to at least 16 characters");
  }
  return secret;
}

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function hmac(value: string): string {
  return createHmac("sha256", getSecret()).update(value).digest("base64url");
}

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  return bufA.length === bufB.length && timingSafeEqual(bufA, bufB);
}

const cookieOptions = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
};

/* ------------------------------ Admin sessions ----------------------------- */

export async function createAdminSession(
  userId: string,
  meta: { ip?: string; userAgent?: string } = {}
) {
  const raw = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

  await prisma.session.create({
    data: {
      tokenHash: sha256(raw),
      userId,
      expiresAt,
      ip: meta.ip ?? null,
      userAgent: meta.userAgent?.slice(0, 255) ?? null,
    },
  });

  const jar = await cookies();
  jar.set(ADMIN_COOKIE, raw, {
    ...cookieOptions,
    maxAge: SESSION_TTL_MS / 1000,
  });
}

export async function getAdminSession() {
  const jar = await cookies();
  const raw = jar.get(ADMIN_COOKIE)?.value;
  if (!raw) return null;

  const session = await prisma.session.findUnique({
    where: { tokenHash: sha256(raw) },
    include: { user: true },
  });

  if (!session || session.expiresAt < new Date() || !session.user.active) {
    return null;
  }
  return session;
}

export async function getAdminUser() {
  const session = await getAdminSession();
  return session?.user ?? null;
}

export async function destroyAdminSession() {
  const jar = await cookies();
  const raw = jar.get(ADMIN_COOKIE)?.value;
  if (raw) {
    await prisma.session.deleteMany({ where: { tokenHash: sha256(raw) } });
    jar.delete(ADMIN_COOKIE);
  }
}

/* ------------------------------ Rider sessions ----------------------------- */

/**
 * Stateless, HMAC-signed rider session. The payload is
 * `<riderId>.<expiryMs>` and the signature prevents tampering.
 */
export async function createRiderSession(riderId: string) {
  const expiry = Date.now() + SESSION_TTL_MS;
  const payload = `${riderId}.${expiry}`;
  const token = `${payload}.${hmac(payload)}`;

  const jar = await cookies();
  jar.set(RIDER_COOKIE, token, {
    ...cookieOptions,
    maxAge: SESSION_TTL_MS / 1000,
  });
}

export async function getRiderSession() {
  const jar = await cookies();
  const token = jar.get(RIDER_COOKIE)?.value;
  if (!token) return null;

  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [riderId, expiryStr, signature] = parts;
  const payload = `${riderId}.${expiryStr}`;

  if (!safeEqual(signature, hmac(payload))) return null;
  if (Number(expiryStr) < Date.now()) return null;

  const rider = await prisma.rider.findUnique({ where: { id: riderId } });
  if (!rider || !rider.active) return null;
  return rider;
}

export async function destroyRiderSession() {
  const jar = await cookies();
  jar.delete(RIDER_COOKIE);
}

/* ----------------------------- Partner sessions ---------------------------- */

const PARTNER_COOKIE = "sg_partner";

/**
 * Same stateless HMAC scheme as the rider portal, scoped to a marketplace
 * partner (supplier or intermediary hub). Opaque to the client; the payload is
 * `<partnerId>.<expiryMs>` plus an HMAC signature.
 */
export async function createPartnerSession(partnerId: string) {
  const expiry = Date.now() + SESSION_TTL_MS;
  const payload = `${partnerId}.${expiry}`;
  const token = `${payload}.${hmac(payload)}`;

  const jar = await cookies();
  jar.set(PARTNER_COOKIE, token, {
    ...cookieOptions,
    maxAge: SESSION_TTL_MS / 1000,
  });
}

export async function getPartnerSession() {
  const jar = await cookies();
  const token = jar.get(PARTNER_COOKIE)?.value;
  if (!token) return null;

  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [partnerId, expiryStr, signature] = parts;
  const payload = `${partnerId}.${expiryStr}`;

  if (!safeEqual(signature, hmac(payload))) return null;
  if (Number(expiryStr) < Date.now()) return null;

  const partner = await prisma.chainPartner.findUnique({
    where: { id: partnerId },
  });
  if (!partner || !partner.active) return null;
  return partner;
}

export async function destroyPartnerSession() {
  const jar = await cookies();
  jar.delete(PARTNER_COOKIE);
}

/* -------------------------------- Utilities -------------------------------- */

export function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]!.trim();
  return "local";
}
