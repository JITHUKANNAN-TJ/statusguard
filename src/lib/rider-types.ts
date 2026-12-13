/** Shared types for the rider portal. */

export interface RiderProfile {
  id: string;
  employeeId: string;
  name: string;
  phone?: string;
  reliabilityScore: number;
  deviceFingerprint?: string;
}

export interface RiderShipment {
  id: string;
  trackingId: string;
  consigneeName: string;
  address: string;
  latitude: number;
  longitude: number;
  status: string;
  otp: string;
  otpVerified: boolean;
  /** Present when this shipment belongs to a marketplace order. */
  orderNumber: string | null;
}

/** Shape of the session payload returned by `/api/rider/shipments`. */
export interface RiderSessionPayload {
  rider: RiderProfile;
  shipments: RiderShipment[];
}

export interface ScanCheck {
  id: string;
  label: string;
  passed: boolean;
  severity: string;
  detail: string;
  value?: string;
}

/** Shape of the verdict returned by `/api/status`. */
export interface ScanResult {
  verdict: "ACCEPTED" | "REVIEW" | "BLOCKED";
  anomalyScore: number;
  distanceMeters: number;
  checks: ScanCheck[];
  reason: string;
  applied: boolean;
}

export type GpsState =
  | { phase: "idle" }
  | { phase: "locating" }
  | { phase: "ready"; lat: number; lng: number; label: string };

/** One row of the rider's scan history (`/api/rider/events`). */
export interface RiderHistoryEvent {
  id: string;
  type: string;
  verdict: "ACCEPTED" | "REVIEW" | "BLOCKED";
  anomalyScore: number;
  distanceMeters: number;
  timestamp: string;
  reason: string;
  notes: string | null;
  photoUrl: string | null;
  shipment: { trackingId: string; consigneeName: string };
}

/** Local key under which this device's fingerprint is remembered. */
export const FP_KEY = "sg_device_fingerprint";
