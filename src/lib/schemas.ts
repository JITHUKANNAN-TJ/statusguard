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
  notes: z.string().max(500).optional(),
});

export const confirmSchema = z.object({
  trackingId: z.string().trim().min(4).max(64),
  response: z.enum(["DELIVERED", "NOT_DELIVERED", "PARTIAL"]),
  comment: z.string().max(500).optional(),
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

export const whatsappSendSchema = z.object({
  shipmentId: z.string().trim().min(1).max(64),
  /** Optional override so demos can target a registered test number. */
  phone: z
    .string()
    .trim()
    .max(32)
    .regex(/^[+\d\s()-]*$/, "Phone must contain only digits and + ( ) -")
    .optional(),
});
