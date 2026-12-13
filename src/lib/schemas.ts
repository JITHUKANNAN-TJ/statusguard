import { z } from "zod";

/** Shared Zod schemas — every API route validates input with these. */

export const loginSchema = z.object({
  username: z.string().trim().min(1).max(64),
  password: z.string().min(1).max(128),
});

export const riderLoginSchema = z.object({
  employeeId: z.string().trim().min(3).max(32),
  pin: z.string().regex(/^\d{4,6}$/, "PIN must be 4–6 digits"),
});

export const statusEventSchema = z.object({
  shipmentId: z.string().min(1).max(64),
  type: z.enum(["OUT_FOR_DELIVERY", "DELIVERED", "UNDELIVERED"]),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  timestamp: z.iso.datetime(),
  deviceFingerprint: z.string().min(8).max(128).optional(),
  otp: z.string().regex(/^\d{6}$/).optional(),
  hasPhoto: z.boolean().optional(),
  /** URL returned by `POST /api/uploads` after a camera capture or upload. */
  photoUrl: z
    .string()
    .regex(
      /^\/api\/uploads\/[a-f0-9]{32}\.(jpg|png|webp)$/,
      "Photo must be uploaded before it can be attached"
    )
    .optional(),
  notes: z.string().max(500).optional(),
});

export const exceptionActionSchema = z.object({
  action: z.enum(["RESOLVE", "ESCALATE", "REOPEN"]),
  resolution: z.string().max(500).optional(),
});

export const shipmentSearchSchema = z.object({
  q: z.string().trim().max(64).optional(),
  status: z
    .enum(["IN_TRANSIT", "OUT_FOR_DELIVERY", "DELIVERED", "UNDELIVERED", "RETURNED"])
    .optional(),
});

export const partnerLoginSchema = z.object({
  code: z.string().trim().min(3).max(32),
  pin: z.string().regex(/^\d{4,6}$/, "PIN must be 4–6 digits"),
});

const orderLineSchema = z.object({
  productId: z.string().trim().min(1).max(64),
  quantity: z.number().int().min(1).max(10),
});

export const orderInputSchema = z.object({
  customerName: z.string().trim().min(2).max(80),
  customerPhone: z
    .string()
    .trim()
    .min(8)
    .max(24)
    .regex(/^[+\d\s()-]+$/, "Enter a valid phone number"),
  address: z.string().trim().min(5).max(240),
  landmark: z.string().trim().max(120).optional(),
  cityId: z.string().trim().min(2).max(32),
  pincode: z.string().trim().min(4).max(10),
  items: z.array(orderLineSchema).min(1).max(10),
});

export const partnerActionSchema = z.object({
  orderId: z.string().trim().min(1).max(64),
  action: z.enum(["DISPATCH", "RECEIVE", "HANDOVER"]),
});

export const orderReleaseSchema = z.object({
  note: z.string().trim().max(500).optional(),
});

export const aiRiskRequestSchema = z.object({
  refresh: z.boolean().optional(),
});
