/**
 * Marketplace chain constants shared by the storefront, partner portal and
 * server-side order service. Client-safe: no Node or Prisma imports.
 */

export interface CityZone {
  id: string;
  name: string;
  state: string;
  latitude: number;
  longitude: number;
  /** PIN prefixes accepted for this city. */
  pinPrefixes: string[];
  etaDays: number;
}

/** Demo serviceable cities, anchored around the Bengaluru hub. */
export const CITY_ZONES: CityZone[] = [
  {
    id: "bengaluru",
    name: "Bengaluru",
    state: "Karnataka",
    latitude: 12.9719,
    longitude: 77.6412,
    pinPrefixes: ["56"],
    etaDays: 1,
  },
  {
    id: "hosur",
    name: "Hosur",
    state: "Tamil Nadu",
    latitude: 12.7409,
    longitude: 77.8253,
    pinPrefixes: ["635"],
    etaDays: 2,
  },
  {
    id: "mysuru",
    name: "Mysuru",
    state: "Karnataka",
    latitude: 12.2958,
    longitude: 76.6394,
    pinPrefixes: ["57"],
    etaDays: 3,
  },
  {
    id: "chennai",
    name: "Chennai",
    state: "Tamil Nadu",
    latitude: 13.0827,
    longitude: 80.2707,
    pinPrefixes: ["60"],
    etaDays: 4,
  },
];

export function cityZone(id: string): CityZone | undefined {
  return CITY_ZONES.find((city) => city.id === id);
}

/** Main provider who owns the stock. */
export const SUPPLIER_NODE = {
  code: "SUP-01",
  name: "Apex Supply Co.",
  city: "Bengaluru",
  latitude: 12.9121,
  longitude: 77.6446,
} as const;

/** Intermediate distribution hub that hands over to last-mile associates. */
export const HUB_NODE = {
  code: "HUB-01",
  name: "MetroLink Distribution",
  city: "Bengaluru",
  latitude: 12.9352,
  longitude: 77.6245,
} as const;

export const DEMO_CHECKOUT = {
  customerName: "Aarav Mehta",
  customerPhone: "+91 98450 22110",
  address: "14, 3rd Cross, Indiranagar",
  landmark: "Opposite Metro station",
  cityId: "bengaluru",
  pincode: "560038",
} as const;
