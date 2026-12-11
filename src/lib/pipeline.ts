/**
 * Real-time status update validation pipeline.
 *
 * Every delivery status code (DELIVERED / UNDELIVERED / …) must pass through
 * these checks BEFORE it is accepted into the system. The pipeline is a pure
 * function so it can be unit-tested and reused by the API route.
 */
import {
  GEOFENCE,
  MAX_PLAUSIBLE_SPEED_MPS,
  haversineMeters,
} from "./geo";

export type StatusType =
  | "IN_TRANSIT"
  | "OUT_FOR_DELIVERY"
  | "DELIVERED"
  | "UNDELIVERED"
  | "RETURNED";

export type Verdict = "ACCEPTED" | "REVIEW" | "BLOCKED";

export interface PipelineInput {
  /** What the associate is trying to record. */
  type: StatusType;
  /** GPS fix captured on the associate's device. */
  latitude: number;
  longitude: number;
  /** Client-claimed timestamp of the event (ISO 8601). */
  timestamp: string;
  /** Device fingerprint presented by the associate app. */
  deviceFingerprint?: string;
  /** Fingerprint enrolled for the authenticated rider. */
  enrolledFingerprint?: string;
  /** Consignee doorstep coordinates (geofence center). */
  shipmentLatitude: number;
  shipmentLongitude: number;
  /** Previous accepted event for this shipment (velocity / duplicate checks). */
  previousEvent?: { latitude: number; longitude: number; timestamp: string } | null;
  /** Proof of delivery artefacts. */
  hasPhoto?: boolean;
  otp?: string;
  expectedOtp?: string;
  otpVerified?: boolean;
  /** Server time — injected for deterministic tests. */
  now?: Date;
}

export interface CheckResult {
  id: string;
  label: string;
  passed: boolean;
  severity: "block" | "review" | "info";
  detail: string;
  value?: string;
}

export interface PipelineResult {
  verdict: Verdict;
  /** 0–100 anomaly score; higher means more suspicious. */
  anomalyScore: number;
  distanceMeters: number;
  checks: CheckResult[];
  reason: string;
}

const STATUSES_REQUIRING_POD: StatusType[] = ["DELIVERED"];

function band(distance: number): "accept" | "review" | "block" {
  if (distance <= GEOFENCE.ACCEPT) return "accept";
  if (distance <= GEOFENCE.REVIEW) return "review";
  return "block";
}

export function validateStatusUpdate(input: PipelineInput): PipelineResult {
  const now = input.now ?? new Date();
  const eventTime = new Date(input.timestamp);
  const checks: CheckResult[] = [];

  const distance = haversineMeters(
    input.latitude,
    input.longitude,
    input.shipmentLatitude,
    input.shipmentLongitude
  );

  // 1. Device identity — updates must come from the enrolled device.
  if (input.enrolledFingerprint) {
    const ok =
      !!input.deviceFingerprint &&
      input.deviceFingerprint === input.enrolledFingerprint;
    checks.push({
      id: "device-auth",
      label: "Device authentication",
      passed: ok,
      severity: "block",
      detail: ok
        ? "Update submitted from the enrolled device."
        : "Device fingerprint does not match the enrolled device for this associate.",
      value: input.deviceFingerprint ?? "missing",
    });
  }

  // 2. Geofence — status may only be applied at the consignee's doorstep.
  const geoBand = band(distance);
  checks.push({
    id: "geofence",
    label: "Geofence (consignee doorstep)",
    passed: geoBand === "accept",
    severity: geoBand === "accept" ? "info" : geoBand === "review" ? "review" : "block",
    detail:
      geoBand === "accept"
        ? `Associate is ${Math.round(distance)} m from the delivery address (within ${GEOFENCE.ACCEPT} m).`
        : geoBand === "review"
          ? `Associate is ${Math.round(distance)} m from the delivery address — outside the ${GEOFENCE.ACCEPT} m doorstep radius.`
          : `Associate is ${Math.round(distance)} m from the delivery address — far outside the service area.`,
    value: `${Math.round(distance)} m`,
  });

  // 3. Timestamp sanity — no future or stale scans.
  const skewMs = now.getTime() - eventTime.getTime();
  const timestampOk =
    !Number.isNaN(eventTime.getTime()) &&
    skewMs >= -5 * 60 * 1000 && // not more than 5 min in the future
    skewMs <= 30 * 60 * 1000; // not older than 30 min
  checks.push({
    id: "timestamp",
    label: "Timestamp sanity",
    passed: timestampOk,
    severity: "block",
    detail: timestampOk
      ? "Scan timestamp is within the accepted window."
      : "Scan timestamp is in the future or older than 30 minutes — possible backdated or replayed scan.",
    value: eventTime.toISOString(),
  });

  // 4. Duplicate scan — same status repeated in quick succession.
  if (input.previousEvent) {
    const prev = new Date(input.previousEvent.timestamp);
    const gapSec = (eventTime.getTime() - prev.getTime()) / 1000;
    const gapMeters = haversineMeters(
      input.previousEvent.latitude,
      input.previousEvent.longitude,
      input.latitude,
      input.longitude
    );
    const dup = gapSec >= 0 && gapSec < 60 && gapMeters < 30;
    checks.push({
      id: "duplicate",
      label: "Duplicate / bulk scan detection",
      passed: !dup,
      severity: "block",
      detail: dup
        ? `Identical status repeated ${Math.round(gapSec)}s after the previous scan — bulk or accidental scan pattern.`
        : "No duplicate scan pattern detected.",
      value: dup ? `${Math.round(gapSec)}s` : undefined,
    });

    // 5. Velocity — impossible travel between consecutive scans.
    if (gapSec > 0) {
      const speed = gapMeters / gapSec;
      const plausible = speed <= MAX_PLAUSIBLE_SPEED_MPS;
      checks.push({
        id: "velocity",
        label: "Travel velocity",
        passed: plausible,
        severity: "block",
        detail: plausible
          ? `Movement between scans is plausible (${speed.toFixed(1)} m/s).`
          : `Implied speed of ${(speed * 3.6).toFixed(0)} km/h between scans is not physically plausible.`,
        value: `${(speed * 3.6).toFixed(0)} km/h`,
      });
    }
  }

  // 6. Proof of delivery for delivered status.
  if (STATUSES_REQUIRING_POD.includes(input.type)) {
    const hasPod = input.hasPhoto || !!input.otp;
    checks.push({
      id: "pod",
      label: "Proof of delivery",
      passed: !!hasPod,
      severity: "review",
      detail: hasPod
        ? "Proof of delivery attached (photo / OTP)."
        : "No photo or OTP proof attached to this delivery.",
    });

    // 7. OTP verification against the consignee code.
    if (input.expectedOtp) {
      const otpOk = !!input.otp && input.otp === input.expectedOtp;
      checks.push({
        id: "otp",
        label: "Consignee OTP",
        passed: otpOk,
        // A wrong code is suspicious (block); a missing one just needs review.
        severity: input.otp ? "block" : "review",
        detail: otpOk
          ? "OTP matches the code shared with the consignee."
          : input.otp
            ? "OTP does not match — consignee has not confirmed this delivery."
            : "No OTP entered — delivery held until the consignee code is verified.",
        value: otpOk ? "match" : input.otp ? "mismatch" : "missing",
      });
    }
  }

  const blocked = checks.filter((c) => !c.passed && c.severity === "block");
  const needsReview = checks.filter((c) => !c.passed && c.severity === "review");

  const verdict: Verdict =
    blocked.length > 0 ? "BLOCKED" : needsReview.length > 0 ? "REVIEW" : "ACCEPTED";

  // Weighted anomaly score: geofence dominates, then device, time, pattern, POD.
  const weights: Record<string, number> = {
    "device-auth": 30,
    geofence: 35,
    timestamp: 15,
    duplicate: 15,
    velocity: 20,
    pod: 10,
    otp: 25,
  };
  const anomalyScore = Math.min(
    100,
    checks
      .filter((c) => !c.passed)
      .reduce((sum, c) => sum + (weights[c.id] ?? 10), 0)
  );

  const reason =
    verdict === "ACCEPTED"
      ? "All validation checks passed."
      : blocked.map((c) => c.detail).join(" ") ||
        needsReview.map((c) => c.detail).join(" ");

  return { verdict, anomalyScore, distanceMeters: distance, checks, reason };
}
