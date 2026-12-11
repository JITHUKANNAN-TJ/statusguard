/**
 * Demo seed: riders, shipments, status history, exceptions and audit trail.
 * Run with: npm run db:seed
 */
import bcrypt from "bcryptjs";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaClient } from "../src/generated/prisma/client";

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

async function main() {
  console.log("Seeding StatusGuard demo data...");

  // Reset (idempotent demo database)
  await prisma.auditLog.deleteMany();
  await prisma.exception.deleteMany();
  await prisma.customerConfirmation.deleteMany();
  await prisma.whatsAppMessage.deleteMany();
  await prisma.statusEvent.deleteMany();
  await prisma.locationPing.deleteMany();
  await prisma.session.deleteMany();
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

  // 2. Customer denies a delivery that the system recorded as delivered.
  const mismatchShipment = shipments[4];
  await prisma.customerConfirmation.create({
    data: {
      shipmentId: mismatchShipment.id,
      response: "NOT_DELIVERED",
      agreed: false,
      channel: "WEB_CHAT",
    },
  });
  await prisma.exception.create({
    data: {
      type: "CUSTOMER_MISMATCH",
      severity: 85,
      detail: `Customer denies delivery of ${mismatchShipment.trackingId}, but the system records DELIVERED.`,
      shipmentId: mismatchShipment.id,
      status: "OPEN",
    },
  });

  // 3. Resolved exception for the audit trail.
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

  console.log(`\n✔ Seeded ${shipments.length} shipments, ${riders.length} riders, ${eventCount} status events.\n`);
  console.log("Demo credentials");
  console.log("  Admin   : admin / StatusGuard@2026");
  console.log("  Rider   : BD-1001 … BD-1005 / PIN 1234");
  console.log("  Try     : BD-1005 (low reliability score) for the blocked-scan demo\n");
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
