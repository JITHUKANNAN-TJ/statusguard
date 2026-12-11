const EARTH_RADIUS_M = 6371000;

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

/** Great-circle distance between two WGS-84 coordinates, in meters. */
export function haversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** Geofence bands used by the validation pipeline (meters). */
export const GEOFENCE = {
  /** Inside this radius the associate is considered at the doorstep. */
  ACCEPT: 100,
  /** Between ACCEPT and REVIEW the update is held for manual review. */
  REVIEW: 500,
} as const;

/** Maximum plausible ground speed between two scans (m/s) — ~108 km/h. */
export const MAX_PLAUSIBLE_SPEED_MPS = 30;
