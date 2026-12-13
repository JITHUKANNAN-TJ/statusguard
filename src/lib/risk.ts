/**
 * Pre-flight risk engine.
 *
 * Runs *before* an order is dispatched. The aim is to catch the mistakes that
 * later become failed deliveries (bad PIN codes, incomplete addresses, fragile
 * multi-unit parcels, long lanes, low-reliability riders) while they are still
 * cheap to fix.
 *
 * Pure and client-safe so the storefront can preview the same result the
 * server will record.
 */
import { cityZone, HUB_NODE } from "./catalog";
import { haversineMeters } from "./geo";

export type RiskLevelName = "LOW" | "MEDIUM" | "HIGH";

export interface RiskFlag {
  code: string;
  label: string;
  detail: string;
  action: string;
  weight: number;
}

export interface RiskAssessment {
  score: number;
  level: RiskLevelName;
  flags: RiskFlag[];
  /** Hub → delivery city distance, in kilometres. */
  distanceKm: number;
}

export interface RiskInput {
  address: string;
  landmark?: string | null;
  pincode: string;
  cityId: string;
  totalCents: number;
  items: { quantity: number; fragile: boolean }[];
  /** Reliability of the associate planned for the last mile. */
  riderReliability: number;
}

const HIGH_THRESHOLD = 50;
const MEDIUM_THRESHOLD = 25;

export function assessOrderRisk(input: RiskInput): RiskAssessment {
  const flags: RiskFlag[] = [];
  const city = cityZone(input.cityId);
  const pincode = input.pincode.replace(/\s+/g, "");

  /* PIN code sanity ------------------------------------------------------- */
  if (!/^\d{6}$/.test(pincode)) {
    flags.push({
      code: "PIN_INVALID",
      label: "PIN code is not 6 digits",
      detail: "A malformed PIN code cannot be routed or serviceability-checked.",
      action: "Confirm the 6-digit PIN code with the customer before dispatch.",
      weight: 30,
    });
  } else if (city && !city.pinPrefixes.some((prefix) => pincode.startsWith(prefix))) {
    flags.push({
      code: "PIN_CITY_MISMATCH",
      label: "City and PIN code do not match",
      detail: `PIN ${pincode} is outside the ${city.name} routing prefixes (${city.pinPrefixes.join(", ")}).`,
      action: "Re-check the city and PIN code together — mismatches cause hub misroutes.",
      weight: 20,
    });
  }

  /* Address quality ------------------------------------------------------- */
  const address = input.address.trim();
  if (address.length < 12 || !/\d/.test(address)) {
    flags.push({
      code: "ADDRESS_INCOMPLETE",
      label: "Address lacks a house or plot number",
      detail: "Last-mile associates cannot confirm the doorstep without a unit number.",
      action: "Ask the customer for the house/plot number before the rider is dispatched.",
      weight: 25,
    });
  }

  if (!input.landmark?.trim()) {
    flags.push({
      code: "LANDMARK_MISSING",
      label: "No nearby landmark",
      detail: "Landmarks reduce doorstep search time and wrong-address attempts.",
      action: "Capture one landmark (metro, school, temple, gate) in the order notes.",
      weight: 10,
    });
  }

  /* Lane / value / handling ---------------------------------------------- */
  const distanceKm = city
    ? Math.round(
        haversineMeters(
          HUB_NODE.latitude,
          HUB_NODE.longitude,
          city.latitude,
          city.longitude
        ) / 1000
      )
    : 0;

  if (distanceKm > 100) {
    flags.push({
      code: "INTER_CITY_LANE",
      label: `Long-haul lane · ${distanceKm} km`,
      detail: "The parcel crosses the hub's local service area and needs a booked line-haul.",
      action: "Add one buffer day to the promise date and book the inter-city lane up front.",
      weight: 15,
    });
  }

  if (input.totalCents > 1_000_000) {
    flags.push({
      code: "HIGH_VALUE",
      label: "High-value order",
      detail: "Orders above ₹10,000 need verified handover evidence.",
      action: "Require consignee OTP and photo proof at handover.",
      weight: 15,
    });
  }

  const fragileUnits = input.items
    .filter((item) => item.fragile)
    .reduce((sum, item) => sum + item.quantity, 0);
  if (fragileUnits > 2) {
    flags.push({
      code: "FRAGILE_MULTI_UNIT",
      label: "Fragile multi-unit parcel",
      detail: `${fragileUnits} fragile units increase transit-damage risk.`,
      action: "Add fragile packing and capture a handover photo at every leg.",
      weight: 10,
    });
  }

  /* Rider capacity -------------------------------------------------------- */
  if (input.riderReliability < 80) {
    flags.push({
      code: "LOW_RIDER_RELIABILITY",
      label: "Planned associate below 80% reliability",
      detail: `The assigned associate is at ${Math.round(input.riderReliability)}% reliability.`,
      action: "Assign a rider at or above 80% reliability, or schedule a supervisor check.",
      weight: 25,
    });
  }

  const score = Math.min(
    100,
    flags.reduce((sum, flag) => sum + flag.weight, 0)
  );
  const level: RiskLevelName =
    score >= HIGH_THRESHOLD ? "HIGH" : score >= MEDIUM_THRESHOLD ? "MEDIUM" : "LOW";

  return { score, level, flags, distanceKm };
}
