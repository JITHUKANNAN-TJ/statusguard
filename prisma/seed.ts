/**
 * Demo seed: riders, shipments, status history, exceptions and audit trail.
 * Run with: npm run db:seed
 */
import bcrypt from "bcryptjs";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaClient } from "../src/generated/prisma/client";
import { cityZone } from "../src/lib/catalog";
import type {
  LegStatus,
  OrderStatus,
  RiskLevel,
  StatusType,
} from "../src/generated/prisma/enums";

const adapter = new PrismaBetterSqlite3({
  url: process.env.DATABASE_URL ?? "file:./prisma/dev.db",
});
const prisma = new PrismaClient({ adapter });

const NOW = Date.now();
const hoursAgo = (h: number) => new Date(NOW - h * 60 * 60 * 1000);

/** [lat, lng] anchors around IIT Bombay (Powai, Mumbai). */
const PLACES = {
  "IIT Bombay": [19.1334, 72.9133],
  "Powai Lake": [19.1197, 72.9056],
  "Hiranandani Gardens": [19.1176, 72.9060],
  Chandivali: [19.1134, 72.9189],
  Kanjurmarg: [19.1334, 72.8892],
  "Saki Naka": [19.1094, 72.8892],
  "Andheri East": [19.1136, 72.8696],
  Bhandup: [19.1500, 72.8800],
  Nahur: [19.1483, 72.9314],
  Mulund: [19.1666, 72.9430],
} as const;

const jitter = (base: number, spread: number) =>
  base + (Math.random() * 2 - 1) * spread;

interface DemoOrderSpec {
  orderNumber: string;
  trackingId: string;
  customer: {
    name: string;
    phone: string;
    address: string;
    landmark?: string;
    cityId: string;
    pincode: string;
  };
  status: OrderStatus;
  riskScore: number;
  riskLevel: RiskLevel;
  riskFlags: {
    code: string;
    label: string;
    detail: string;
    action: string;
    weight: number;
  }[];
  preflightAck?: boolean;
  preflightNote?: string;
  items: { sku: string; quantity: number }[];
  placedHoursAgo: number;
  promisedInDays: number;
  deliveredHoursAgo?: number;
  shipment: {
    status: StatusType;
    riderEmployeeId?: string;
    otp: string;
    otpVerified?: boolean;
    otpSentHoursAgo?: number;
    otpChannel?: string;
    otpError?: string;
  };
  legs: {
    status: LegStatus;
    departedHoursAgo?: number;
    arrivedHoursAgo?: number;
    etaInHours?: number;
  }[];
  events: {
    type: string;
    title: string;
    detail?: string;
    actor: string;
    hoursAgo: number;
  }[];
}

async function main() {
  console.log("Seeding StatusGuard demo data...");

  // Reset (idempotent demo database)
  await prisma.auditLog.deleteMany();
  await prisma.exception.deleteMany();
  await prisma.whatsAppMessage.deleteMany();
  await prisma.statusEvent.deleteMany();
  await prisma.locationPing.deleteMany();
  await prisma.session.deleteMany();
  await prisma.orderEvent.deleteMany();
  await prisma.shipmentLeg.deleteMany();
  await prisma.orderItem.deleteMany();
  await prisma.order.deleteMany();
  await prisma.product.deleteMany();
  await prisma.chainPartner.deleteMany();
  await prisma.shipment.deleteMany();
  await prisma.rider.deleteMany();
  await prisma.user.deleteMany();

  /* -------------------------------- Users -------------------------------- */
  const admin = await prisma.user.create({
    data: {
      username: "admin",
      passwordHash: await bcrypt.hash("StatusGuard@2026", 10),
      role: "ADMIN",
      displayName: "Operations Admin",
    },
  });

  await prisma.user.create({
    data: {
      username: "supervisor",
      passwordHash: await bcrypt.hash("Supervisor@2026", 10),
      role: "ADMIN",
      displayName: "Exception Supervisor",
    },
  });

  /* ------------------------------- Riders -------------------------------- */
  const riderSeeds = [
    { employeeId: "BD-1001", name: "Ravi Kumar", phone: "+91 98400 11101", score: 97 },
    { employeeId: "BD-1002", name: "Arun Prasad", phone: "+91 98400 11102", score: 94 },
    { employeeId: "BD-1003", name: "Suresh Babu", phone: "+91 98400 11103", score: 88 },
    { employeeId: "BD-1004", name: "Mohammed Irfan", phone: "+91 98400 11104", score: 91 },
    { employeeId: "BD-1005", name: "Deepak Sharma", phone: "+91 98400 11105", score: 62 },
  ];

  const riders = [];
  for (const seed of riderSeeds) {
    const { score, ...data } = seed;
    riders.push(
      await prisma.rider.create({
        data: {
          ...data,
          pinHash: await bcrypt.hash("1234", 10),
          deviceFingerprint: `device-${seed.employeeId.toLowerCase()}-v1`,
          reliabilityScore: score,
        },
      })
    );
  }

  /* ------------------------------ Partners ------------------------------- */
  const partnerPinHash = await bcrypt.hash("2468", 10);
  const supplier = await prisma.chainPartner.create({
    data: {
      code: "SUP-01",
      name: "Apex Supply Co.",
      role: "SUPPLIER",
      city: "Bengaluru",
      latitude: 12.9121,
      longitude: 77.6446,
      pinHash: partnerPinHash,
    },
  });
  const hub = await prisma.chainPartner.create({
    data: {
      code: "HUB-01",
      name: "MetroLink Distribution",
      role: "INTERMEDIARY",
      city: "Bengaluru",
      latitude: 12.9352,
      longitude: 77.6245,
      pinHash: partnerPinHash,
    },
  });

  /* ------------------------------ Catalog -------------------------------- */
  const productSeeds = [
    {
      sku: "APX-CHAIR-01",
      name: "ErgoFlex Office Chair",
      description:
        "Mesh-back task chair with adjustable lumbar support and 4D armrests.",
      category: "Workspace",
      priceCents: 849_900,
      stock: 24,
      fragile: false,
    },
    {
      sku: "APX-DESK-02",
      name: "AeroDesk Standing Desk",
      description:
        "Dual-motor sit-stand desk, 120 × 60 cm bamboo top, memory presets.",
      category: "Workspace",
      priceCents: 2_199_900,
      stock: 12,
      fragile: true,
    },
    {
      sku: "APX-LAMP-03",
      name: "Halo Desk Lamp",
      description:
        "Dimmable LED task lamp with warm-to-cool temperature control.",
      category: "Lighting",
      priceCents: 229_900,
      stock: 40,
      fragile: true,
    },
    {
      sku: "APX-MON-04",
      name: '27" QHD Monitor',
      description:
        "2560 × 1440 IPS panel, 100 Hz, USB-C 65 W power delivery.",
      category: "Electronics",
      priceCents: 1_849_900,
      stock: 18,
      fragile: true,
    },
    {
      sku: "APX-KEY-05",
      name: "Tactile Mechanical Keyboard",
      description:
        "75% hot-swappable layout, PBT keycaps, wired and Bluetooth.",
      category: "Electronics",
      priceCents: 419_900,
      stock: 60,
      fragile: false,
    },
    {
      sku: "APX-PACK-06",
      name: "Transit Daypack 24L",
      description:
        "Weather-resistant commuter pack with a padded 16-inch laptop bay.",
      category: "Travel",
      priceCents: 349_900,
      stock: 35,
      fragile: false,
    },
  ];

  const products = [];
  for (const seed of productSeeds) {
    products.push(
      await prisma.product.create({
        data: { ...seed, supplierId: supplier.id },
      })
    );
  }

  /* ------------------------------ Shipments ------------------------------ */
  const names = [
    "Lakshmi Venkatesan", "Aisha Rahman", "Vignesh R", "Priya Menon",
    "Karthik Subramanian", "Neha Reddy", "Arjun Nair", "Divya Shankar",
    "Rohan Gupta", "Meenakshi Iyer", "Faizal Ahmed", "Sneha Kulkarni",
    "Manoj Verma", "Ananya Das", "Suresh Raina",
  ];
  const places = Object.keys(PLACES) as (keyof typeof PLACES)[];
  const statuses = [
    "DELIVERED", "DELIVERED", "OUT_FOR_DELIVERY", "IN_TRANSIT", "DELIVERED",
    "UNDELIVERED", "OUT_FOR_DELIVERY", "DELIVERED", "IN_TRANSIT", "DELIVERED",
    "OUT_FOR_DELIVERY", "DELIVERED", "IN_TRANSIT", "UNDELIVERED", "DELIVERED",
  ] as const;

  const shipments = [];
  for (let i = 0; i < 15; i++) {
    const place = places[i % places.length];
    const [lat, lng] = PLACES[place];
    const status = statuses[i];
    const otp = String(100000 + Math.floor(Math.random() * 900000));

    shipments.push(
      await prisma.shipment.create({
        data: {
          trackingId: `BD${String(70450000 + i * 137)}`,
          consigneeName: names[i],
          consigneePhone: `+91 9${String(700000000 + i * 11111111).slice(0, 9)}`,
          address: `${12 + i}, ${place}, Powai, Mumbai - 400076`,
          latitude: jitter(lat, 0.001),
          longitude: jitter(lng, 0.001),
          status: status === "IN_TRANSIT" ? "IN_TRANSIT" : status,
          otp,
          otpVerified: status === "DELIVERED" && i % 3 !== 0,
          assignedRiderId: riders[i % riders.length].id,
          createdAt: hoursAgo(48 - i * 2),
        },
      })
    );
  }

  /* ---------------------------- Status history --------------------------- */
  let eventCount = 0;
  for (const shipment of shipments) {
    const rider = riders.find((r) => r.id === shipment.assignedRiderId)!;

    // Out-for-delivery event, right at the address.
    await prisma.statusEvent.create({
      data: {
        shipmentId: shipment.id,
        riderId: rider.id,
        type: "OUT_FOR_DELIVERY",
        latitude: shipment.latitude + 0.0002,
        longitude: shipment.longitude - 0.0002,
        distanceMeters: 30,
        timestamp: hoursAgo(6),
        deviceFingerprint: rider.deviceFingerprint,
        anomalyScore: 0,
        verdict: "ACCEPTED",
        reason: "All validation checks passed.",
      },
    });
    eventCount++;

    if (shipment.status === "DELIVERED") {
      await prisma.statusEvent.create({
        data: {
          shipmentId: shipment.id,
          riderId: rider.id,
          type: "DELIVERED",
          latitude: shipment.latitude + 0.0001,
          longitude: shipment.longitude + 0.0001,
          distanceMeters: 15,
          timestamp: hoursAgo(5),
          deviceFingerprint: rider.deviceFingerprint,
          anomalyScore: 0,
          verdict: "ACCEPTED",
          reason: "All validation checks passed.",
        },
      });
      eventCount++;
    }

    if (shipment.status === "UNDELIVERED") {
      await prisma.statusEvent.create({
        data: {
          shipmentId: shipment.id,
          riderId: rider.id,
          type: "UNDELIVERED",
          latitude: shipment.latitude + 0.0004,
          longitude: shipment.longitude + 0.0003,
          distanceMeters: 55,
          timestamp: hoursAgo(4),
          deviceFingerprint: rider.deviceFingerprint,
          anomalyScore: 10,
          verdict: "REVIEW",
          reason: "No photo or OTP proof attached to this delivery attempt.",
        },
      });
      eventCount++;

      await prisma.exception.create({
        data: {
          type: "MISSING_POD",
          severity: 45,
          detail: `Undelivered attempt for ${shipment.trackingId} without photo proof.`,
          shipmentId: shipment.id,
        },
      });
    }
  }

  /* -------------------- Historical events (7-day trend) ------------------ */
  const historyVerdicts = [
    "ACCEPTED", "ACCEPTED", "ACCEPTED", "ACCEPTED", "ACCEPTED",
    "REVIEW", "ACCEPTED", "ACCEPTED", "BLOCKED", "ACCEPTED",
  ] as const;
  for (let day = 6; day >= 1; day--) {
    for (let k = 0; k < 5; k++) {
      const shipment = shipments[(day * 5 + k) % shipments.length];
      const rider = riders.find((r) => r.id === shipment.assignedRiderId)!;
      const verdict = historyVerdicts[(day + k) % historyVerdicts.length];
      const far = verdict === "BLOCKED";
      const when = new Date();
      when.setHours(9 + k, (day * 7 + k * 11) % 60, 0, 0);
      when.setDate(when.getDate() - day);

      await prisma.statusEvent.create({
        data: {
          shipmentId: shipment.id,
          riderId: rider.id,
          type: k % 3 === 0 ? "OUT_FOR_DELIVERY" : "DELIVERED",
          latitude: far ? shipment.latitude + 0.015 : shipment.latitude + 0.0002,
          longitude: far ? shipment.longitude - 0.012 : shipment.longitude + 0.0002,
          distanceMeters: far ? 1750 : 35,
          timestamp: when,
          createdAt: when,
          deviceFingerprint: rider.deviceFingerprint,
          anomalyScore:
            verdict === "BLOCKED" ? 75 : verdict === "REVIEW" ? 35 : 0,
          verdict,
          reason:
            verdict === "ACCEPTED"
              ? "All validation checks passed."
              : verdict === "REVIEW"
                ? "Held for verification — proof of delivery incomplete."
                : "Scan recorded far outside the consignee geofence.",
        },
      });
      eventCount++;
    }
  }

  /* --------------------- Suspicious demo scenarios ----------------------- */
  // 1. False "Delivered" scan recorded 2.4 km away from the consignee.
  const falseShipment = shipments[1];
  const farEvent = await prisma.statusEvent.create({
    data: {
      shipmentId: falseShipment.id,
      riderId: riders[4].id,
      type: "DELIVERED",
      latitude: falseShipment.latitude + 0.021,
      longitude: falseShipment.longitude - 0.018,
      distanceMeters: 2410,
      timestamp: hoursAgo(3),
      deviceFingerprint: "device-bd-1005-v1",
      anomalyScore: 85,
      verdict: "BLOCKED",
      reason:
        "Associate is 2410 m from the delivery address — far outside the service area.",
    },
  });
  await prisma.exception.create({
    data: {
      type: "OUT_OF_GEOFENCE",
      severity: 90,
      detail: `False DELIVERED scan attempt on ${falseShipment.trackingId} — associate was 2.4 km away.`,
      shipmentId: falseShipment.id,
      statusEventId: farEvent.id,
      status: "OPEN",
    },
  });
  eventCount++;

  // 2. Resolved exception for the audit trail.
  await prisma.exception.create({
    data: {
      type: "SUSPICIOUS_PATTERN",
      severity: 60,
      detail: `Bulk scan pattern detected for rider BD-1003 — 6 scans in 90 seconds.`,
      shipmentId: shipments[7].id,
      status: "RESOLVED",
      resolution: "Verified with dispatcher — genuine bulk delivery at an apartment complex.",
      assignedToId: admin.id,
    },
  });

  /* --------------------------- Marketplace orders ------------------------ */
  const riderByEmployee = new Map(riders.map((r) => [r.employeeId, r]));
  const productBySku = new Map(products.map((p) => [p.sku, p]));

  async function seedOrder(spec: DemoOrderSpec) {
    const city = cityZone(spec.customer.cityId);
    if (!city) throw new Error(`Unknown city ${spec.customer.cityId}`);

    const lines = spec.items.map((item) => {
      const product = productBySku.get(item.sku);
      if (!product) throw new Error(`Unknown product ${item.sku}`);
      return { product, quantity: item.quantity };
    });
    const totalCents = lines.reduce(
      (sum, line) => sum + line.product.priceCents * line.quantity,
      0
    );

    const placedAt = hoursAgo(spec.placedHoursAgo);
    const promisedAt = new Date(NOW + spec.promisedInDays * 24 * 60 * 60 * 1000);
    const rider = spec.shipment.riderEmployeeId
      ? riderByEmployee.get(spec.shipment.riderEmployeeId)
      : undefined;

    const shipment = await prisma.shipment.create({
      data: {
        trackingId: spec.trackingId,
        consigneeName: spec.customer.name,
        consigneePhone: spec.customer.phone,
        address: [spec.customer.address, spec.customer.landmark]
          .filter(Boolean)
          .join(", "),
        latitude: jitter(city.latitude, 0.002),
        longitude: jitter(city.longitude, 0.002),
        status: spec.shipment.status,
        otp: spec.shipment.otp,
        otpVerified: spec.shipment.otpVerified ?? false,
        otpSentAt:
          spec.shipment.otpSentHoursAgo === undefined
            ? null
            : hoursAgo(spec.shipment.otpSentHoursAgo),
        otpChannel: spec.shipment.otpChannel ?? null,
        otpError: spec.shipment.otpError ?? null,
        assignedRiderId: rider?.id ?? null,
        createdAt: placedAt,
      },
    });

    const legs = spec.legs.map((leg, index) => {
      const seq = index + 1;
      return {
        seq,
        carrier:
          seq === 1
            ? `${supplier.name} fleet`
            : seq === 2
              ? "MetroLink line-haul"
              : "Last-mile associate",
        fromLabel:
          seq === 1 ? `${supplier.name} · ${supplier.city}` : hub.name,
        toLabel:
          seq === 1
            ? hub.name
            : seq === 2
              ? "Last-mile dispatch bay"
              : `${city.name} · customer`,
        status: leg.status,
        partnerId: seq === 3 ? hub.id : seq === 2 ? hub.id : supplier.id,
        riderId: seq === 3 ? (rider?.id ?? null) : null,
        departedAt:
          leg.departedHoursAgo === undefined
            ? null
            : hoursAgo(leg.departedHoursAgo),
        arrivedAt:
          leg.arrivedHoursAgo === undefined ? null : hoursAgo(leg.arrivedHoursAgo),
        etaAt:
          leg.etaInHours === undefined
            ? null
            : new Date(NOW + leg.etaInHours * 60 * 60 * 1000),
      };
    });

    const order = await prisma.order.create({
      data: {
        orderNumber: spec.orderNumber,
        customerName: spec.customer.name,
        customerPhone: spec.customer.phone,
        address: spec.customer.address,
        landmark: spec.customer.landmark ?? null,
        city: city.name,
        pincode: spec.customer.pincode,
        latitude: city.latitude,
        longitude: city.longitude,
        status: spec.status,
        totalCents,
        riskScore: spec.riskScore,
        riskLevel: spec.riskLevel,
        riskFlags: JSON.stringify(spec.riskFlags),
        preflightAck: spec.preflightAck ?? false,
        preflightNote: spec.preflightNote ?? null,
        placedAt,
        promisedAt,
        deliveredAt:
          spec.deliveredHoursAgo === undefined
            ? null
            : hoursAgo(spec.deliveredHoursAgo),
        supplierId: supplier.id,
        intermediaryId: hub.id,
        shipmentId: shipment.id,
        items: {
          create: lines.map((line) => ({
            productId: line.product.id,
            quantity: line.quantity,
            unitPriceCents: line.product.priceCents,
          })),
        },
        legs: { create: legs },
      },
    });

    await prisma.orderEvent.createMany({
      data: spec.events.map((event) => ({
        orderId: order.id,
        type: event.type,
        title: event.title,
        detail: event.detail ?? null,
        actor: event.actor,
        createdAt: hoursAgo(event.hoursAgo),
      })),
    });

    return order;
  }

  await seedOrder({
    orderNumber: "ORD-1042",
    trackingId: "SG10240042",
    customer: {
      name: "Aarav Mehta",
      phone: "+91 98450 22110",
      address: "14, 3rd Cross, Indiranagar",
      landmark: "Opposite Indiranagar Metro",
      cityId: "bengaluru",
      pincode: "560038",
    },
    status: "PLACED",
    riskScore: 0,
    riskLevel: "LOW",
    riskFlags: [],
    items: [
      { sku: "APX-CHAIR-01", quantity: 1 },
      { sku: "APX-LAMP-03", quantity: 1 },
    ],
    placedHoursAgo: 2,
    promisedInDays: 1,
    shipment: { status: "IN_TRANSIT", otp: "164203" },
    legs: [
      { status: "PENDING" },
      { status: "PENDING" },
      { status: "PENDING" },
    ],
    events: [
      {
        type: "ORDER_PLACED",
        title: "Order placed and pre-flight cleared",
        detail: "2 unit(s) · Bengaluru · risk 0/100",
        actor: "Customer storefront",
        hoursAgo: 2,
      },
    ],
  });

  await seedOrder({
    orderNumber: "ORD-1043",
    trackingId: "SG10240043",
    customer: {
      name: "Meera Iyer",
      phone: "+91 99001 44552",
      address: "Flat 7B",
      cityId: "bengaluru",
      pincode: "600042",
    },
    status: "PREFLIGHT_HOLD",
    riskScore: 70,
    riskLevel: "HIGH",
    riskFlags: [
      {
        code: "PIN_CITY_MISMATCH",
        label: "City and PIN code do not match",
        detail:
          "PIN 600042 is outside the Bengaluru routing prefixes (56).",
        action:
          "Re-check the city and PIN code together — mismatches cause hub misroutes.",
        weight: 20,
      },
      {
        code: "ADDRESS_INCOMPLETE",
        label: "Address lacks a house or plot number",
        detail:
          "Last-mile associates cannot confirm the doorstep without a unit number.",
        action: "Ask the customer for the house/plot number before dispatch.",
        weight: 25,
      },
      {
        code: "LANDMARK_MISSING",
        label: "No nearby landmark",
        detail: "Landmarks reduce doorstep search time and wrong-address attempts.",
        action: "Capture one landmark in the order notes.",
        weight: 10,
      },
      {
        code: "HIGH_VALUE",
        label: "High-value order",
        detail: "Orders above ₹10,000 need verified handover evidence.",
        action: "Require consignee OTP and photo proof at handover.",
        weight: 15,
      },
    ],
    items: [
      { sku: "APX-MON-04", quantity: 1 },
      { sku: "APX-DESK-02", quantity: 1 },
    ],
    placedHoursAgo: 5,
    promisedInDays: 2,
    shipment: { status: "IN_TRANSIT", otp: "907441" },
    legs: [
      { status: "PENDING" },
      { status: "PENDING" },
      { status: "PENDING" },
    ],
    events: [
      {
        type: "ORDER_PLACED",
        title: "Order placed",
        detail: "2 unit(s) · Bengaluru · risk 70/100",
        actor: "Customer storefront",
        hoursAgo: 5,
      },
      {
        type: "PREFLIGHT_HOLD",
        title: "Pre-flight hold raised",
        detail:
          "City and PIN code do not match · Address lacks a house or plot number · No nearby landmark · High-value order",
        actor: "Risk engine",
        hoursAgo: 5,
      },
    ],
  });

  await seedOrder({
    orderNumber: "ORD-1044",
    trackingId: "SG10240044",
    customer: {
      name: "Rahul Nair",
      phone: "+91 98200 77331",
      address: "22, 5th Main, Koramangala",
      landmark: "Near Forum Mall",
      cityId: "bengaluru",
      pincode: "560034",
    },
    status: "OUT_FOR_DELIVERY",
    riskScore: 25,
    riskLevel: "MEDIUM",
    riskFlags: [
      {
        code: "HIGH_VALUE",
        label: "High-value order",
        detail: "Orders above ₹10,000 need verified handover evidence.",
        action: "Require consignee OTP and photo proof at handover.",
        weight: 15,
      },
      {
        code: "FRAGILE_MULTI_UNIT",
        label: "Fragile multi-unit parcel",
        detail: "3 fragile units increase transit-damage risk.",
        action: "Add fragile packing and capture a handover photo at every leg.",
        weight: 10,
      },
    ],
    items: [
      { sku: "APX-DESK-02", quantity: 1 },
      { sku: "APX-LAMP-03", quantity: 2 },
    ],
    placedHoursAgo: 26,
    promisedInDays: 0,
    shipment: {
      status: "OUT_FOR_DELIVERY",
      riderEmployeeId: "BD-1001",
      otp: "482915",
      otpSentHoursAgo: 2,
      otpChannel: "SMS",
    },
    legs: [
      { status: "ARRIVED", departedHoursAgo: 24, arrivedHoursAgo: 20 },
      { status: "ARRIVED", departedHoursAgo: 20, arrivedHoursAgo: 8 },
      { status: "IN_TRANSIT", departedHoursAgo: 7, etaInHours: 2 },
    ],
    events: [
      {
        type: "ORDER_PLACED",
        title: "Order placed",
        detail: "3 unit(s) · Bengaluru · risk 25/100",
        actor: "Customer storefront",
        hoursAgo: 26,
      },
      {
        type: "LEG_DISPATCHED",
        title: "Apex Supply Co. dispatched the parcel",
        detail: "Line-haul to MetroLink Distribution",
        actor: "Apex Supply Co.",
        hoursAgo: 24,
      },
      {
        type: "LEG_ARRIVED",
        title: "Received at MetroLink Distribution",
        detail: "Inbound scan complete · Apex Supply Co. fleet",
        actor: "MetroLink Distribution",
        hoursAgo: 20,
      },
      {
        type: "HANDED_OVER",
        title: "Handed to the last-mile associate",
        detail: "Ravi Kumar (BD-1001) · delivery due today",
        actor: "MetroLink Distribution",
        hoursAgo: 7,
      },
    ],
  });

  await seedOrder({
    orderNumber: "ORD-1041",
    trackingId: "SG10240041",
    customer: {
      name: "Sneha Kulkarni",
      phone: "+91 90080 66554",
      address: "8, Palm Grove, Jayanagar",
      landmark: "Beside 4th Block park",
      cityId: "bengaluru",
      pincode: "560041",
    },
    status: "DELIVERED",
    riskScore: 0,
    riskLevel: "LOW",
    riskFlags: [],
    items: [
      { sku: "APX-KEY-05", quantity: 1 },
      { sku: "APX-PACK-06", quantity: 1 },
    ],
    placedHoursAgo: 30,
    promisedInDays: 0,
    deliveredHoursAgo: 3,
    shipment: {
      status: "DELIVERED",
      riderEmployeeId: "BD-1002",
      otp: "731204",
      otpVerified: true,
      otpSentHoursAgo: 9,
      otpChannel: "SMS",
    },
    legs: [
      { status: "DELIVERED", departedHoursAgo: 28, arrivedHoursAgo: 24 },
      { status: "DELIVERED", departedHoursAgo: 24, arrivedHoursAgo: 12 },
      { status: "DELIVERED", departedHoursAgo: 10, arrivedHoursAgo: 3 },
    ],
    events: [
      {
        type: "ORDER_PLACED",
        title: "Order placed and pre-flight cleared",
        detail: "2 unit(s) · Bengaluru · risk 0/100",
        actor: "Customer storefront",
        hoursAgo: 30,
      },
      {
        type: "LEG_DISPATCHED",
        title: "Apex Supply Co. dispatched the parcel",
        detail: "Line-haul to MetroLink Distribution",
        actor: "Apex Supply Co.",
        hoursAgo: 28,
      },
      {
        type: "HANDED_OVER",
        title: "Handed to the last-mile associate",
        detail: "Arun Prasad (BD-1002)",
        actor: "MetroLink Distribution",
        hoursAgo: 10,
      },
      {
        type: "DELIVERED",
        title: "Delivered and verified at the doorstep",
        detail: "OTP verified · geofence and photo proof passed.",
        actor: "Last-mile associate",
        hoursAgo: 3,
      },
    ],
  });

  /* ------------------------------ Audit trail ---------------------------- */
  await prisma.auditLog.createMany({
    data: [
      {
        actorId: admin.id,
        action: "LOGIN",
        entity: "User",
        entityId: admin.id,
        ipAddress: "127.0.0.1",
        createdAt: hoursAgo(2),
      },
      {
        action: "STATUS_BLOCKED",
        entity: "StatusEvent",
        entityId: farEvent.id,
        after: JSON.stringify({ trackingId: falseShipment.trackingId, verdict: "BLOCKED" }),
        ipAddress: "127.0.0.1",
        createdAt: hoursAgo(3),
      },
      {
        actorId: admin.id,
        action: "EXCEPTION_RESOLVE",
        entity: "Exception",
        entityId: null,
        after: JSON.stringify({ status: "RESOLVED" }),
        ipAddress: "127.0.0.1",
        createdAt: hoursAgo(1),
      },
    ],
  });

  /* --------------------------- Location pings ---------------------------- */
  for (const rider of riders) {
    const shipment = shipments[0];
    for (let i = 0; i < 4; i++) {
      await prisma.locationPing.create({
        data: {
          riderId: rider.id,
          latitude: jitter(shipment.latitude, 0.01),
          longitude: jitter(shipment.longitude, 0.01),
          timestamp: hoursAgo(6 - i),
        },
      });
    }
  }

  console.log(`\n✔ Seeded ${shipments.length} shipments, ${riders.length} riders, ${eventCount} status events, ${products.length} products and 4 marketplace orders.\n`);
  console.log("Demo credentials");
  console.log("  Admin    : admin / StatusGuard@2026");
  console.log("  Rider    : BD-1001 … BD-1005 / PIN 1234");
  console.log("  Supplier : SUP-01 / PIN 2468");
  console.log("  Hub      : HUB-01 / PIN 2468");
  console.log("  Store    : /store   ·  Track: /track/ORD-1044");
  console.log("  Try      : order ORD-1042 through supplier → hub → rider → OTP\n");
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
