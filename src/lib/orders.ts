import "server-only";

import { randomInt } from "node:crypto";
import { prisma } from "./prisma";
import { assessOrderRisk, type RiskAssessment } from "./risk";
import { cityZone } from "./catalog";
import { logAudit } from "./audit";
import { publish } from "./events";
import { queueOtpDelivery } from "./otp";

/**
 * Order lifecycle: the storefront creates the chain, partners advance their
 * own leg, and the last-mile rider's validated scan closes the order.
 *
 * The pre-flight risk assessment runs first. A HIGH-risk order is parked in
 * PREFLIGHT_HOLD and cannot be dispatched until operations releases it.
 */

export class OrderError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export interface PlaceOrderInput {
  customerName: string;
  customerPhone: string;
  address: string;
  landmark?: string | null;
  cityId: string;
  pincode: string;
  items: { productId: string; quantity: number }[];
}

function orderNumber(): string {
  return `ORD-${String(Date.now()).slice(-6)}${randomInt(10, 100)}`;
}

function trackingNumber(): string {
  return `SG${String(randomInt(10000000, 99999999))}`;
}

function otpCode(): string {
  return String(randomInt(100000, 1000000));
}

export async function previewOrder(input: PlaceOrderInput) {
  const city = cityZone(input.cityId);
  if (!city) throw new OrderError("Choose a serviceable city.");

  if (input.items.length === 0) {
    throw new OrderError("Add at least one product to the order.");
  }

  const products = await prisma.product.findMany({
    where: {
      id: { in: input.items.map((item) => item.productId) },
      active: true,
    },
  });

  if (products.length !== input.items.length) {
    throw new OrderError("One of the selected products is no longer available.");
  }

  const lineItems = input.items.map((item) => {
    const product = products.find((p) => p.id === item.productId)!;
    const quantity = Math.min(10, Math.max(1, Math.round(item.quantity)));
    if (product.stock < quantity) {
      throw new OrderError(`${product.name} has only ${product.stock} left in stock.`);
    }
    return { product, quantity };
  });

  const totalCents = lineItems.reduce(
    (sum, item) => sum + item.product.priceCents * item.quantity,
    0
  );

  const [supplier, hub] = await Promise.all([
    prisma.chainPartner.findUnique({ where: { code: "SUP-01" } }),
    prisma.chainPartner.findUnique({ where: { code: "HUB-01" } }),
  ]);
  if (!supplier || !hub) {
    throw new OrderError("The supply chain is not configured yet.", 503);
  }

  const riders = await prisma.rider.findMany({
    where: { active: true },
    select: {
      id: true,
      name: true,
      employeeId: true,
      reliabilityScore: true,
      _count: { select: { assignedShipments: true } },
    },
  });
  const rider = [...riders].sort(
    (a, b) =>
      a._count.assignedShipments - b._count.assignedShipments ||
      b.reliabilityScore - a.reliabilityScore
  )[0];
  if (!rider) throw new OrderError("No active associate is available.", 503);

  const risk: RiskAssessment = assessOrderRisk({
    address: input.address,
    landmark: input.landmark,
    pincode: input.pincode,
    cityId: input.cityId,
    totalCents,
    items: lineItems.map((item) => ({
      quantity: item.quantity,
      fragile: item.product.fragile,
    })),
    riderReliability: rider.reliabilityScore,
  });

  return { city, lineItems, totalCents, supplier, hub, rider, risk };
}

export async function placeOrder(input: PlaceOrderInput) {
  const preview = await previewOrder(input);
  const {
    city,
    lineItems,
    totalCents,
    supplier,
    hub,
    rider,
    risk,
  } = preview;

  const status = risk.level === "HIGH" ? "PREFLIGHT_HOLD" : "PLACED";
  const promisedAt = new Date(Date.now() + city.etaDays * 24 * 60 * 60 * 1000);


  const created = await prisma.$transaction(async (tx) => {
    for (const item of lineItems) {
      const updated = await tx.product.updateMany({
        where: { id: item.product.id, stock: { gte: item.quantity } },
        data: { stock: { decrement: item.quantity } },
      });
      if (updated.count === 0) {
        throw new OrderError(
          `${item.product.name} went out of stock while placing the order.`
        );
      }
    }

    const shipment = await tx.shipment.create({
      data: {
        trackingId: trackingNumber(),
        consigneeName: input.customerName,
        consigneePhone: input.customerPhone,
        address: [input.address, input.landmark].filter(Boolean).join(", "),
        latitude: city.latitude,
        longitude: city.longitude,
        status: "IN_TRANSIT",
        otp: otpCode(),
      },
    });

    const order = await tx.order.create({
      data: {
        orderNumber: orderNumber(),
        customerName: input.customerName,
        customerPhone: input.customerPhone,
        address: input.address,
        landmark: input.landmark?.trim() || null,
        city: city.name,
        pincode: input.pincode.replace(/\s+/g, ""),
        latitude: city.latitude,
        longitude: city.longitude,
        status,
        totalCents,
        riskScore: risk.score,
        riskLevel: risk.level,
        riskFlags: JSON.stringify(risk.flags),
        promisedAt,
        supplierId: supplier.id,
        intermediaryId: hub.id,
        shipmentId: shipment.id,
        items: {
          create: lineItems.map((item) => ({
            productId: item.product.id,
            quantity: item.quantity,
            unitPriceCents: item.product.priceCents,
          })),
        },
        legs: {
          create: [
            {
              seq: 1,
              carrier: `${supplier.name} fleet`,
              fromLabel: `${supplier.name} · ${supplier.city}`,
              toLabel: hub.name,
              partnerId: supplier.id,
            },
            {
              seq: 2,
              carrier: "MetroLink line-haul",
              fromLabel: hub.name,
              toLabel: "Last-mile hub",
              partnerId: hub.id,
            },
            {
              seq: 3,
              carrier: "Last-mile associate",
              fromLabel: hub.name,
              toLabel: `${city.name} · customer`,
              riderId: rider.id,
            },
          ],
        },
        events: {
          create: [
            {
              type: "ORDER_PLACED",
              title: "Order placed",
              detail: `${lineItems.reduce((n, i) => n + i.quantity, 0)} unit(s) · ${city.name} · risk ${risk.score}/100`,
              actor: "Customer storefront",
            },
            ...(risk.level === "HIGH"
              ? [
                  {
                    type: "PREFLIGHT_HOLD",
                    title: "Pre-flight hold raised",
                    detail: risk.flags.map((flag) => flag.label).join(" · "),
                    actor: "Risk engine",
                  },
                ]
              : []),
          ],
        },
      },
      include: {
        items: { include: { product: true } },
        legs: true,
        events: true,
      },
    });

    return { order, shipment };
  });

  await logAudit({
    action: "ORDER_PLACED",
    entity: "Order",
    entityId: created.order.id,
    after: {
      orderNumber: created.order.orderNumber,
      totalCents,
      risk: risk.level,
      flags: risk.flags.map((flag) => flag.code),
    },
  });

  publish({
    kind: "order",
    action: risk.level === "HIGH" ? "risk_hold" : "placed",
    orderId: created.order.id,
    orderNumber: created.order.orderNumber,
    riskLevel: risk.level,
    detail:
      risk.level === "HIGH"
        ? `Pre-flight hold · ${risk.flags[0]?.label ?? "review required"}`
        : `Order placed · ${city.name}`,
    at: new Date().toISOString(),
  });

  return {
    orderId: created.order.id,
    orderNumber: created.order.orderNumber,
    trackingId: created.shipment.trackingId,
    totalCents,
    risk,
    status,
    rider: { name: rider.name, employeeId: rider.employeeId },
  };
}

/* ------------------------------- Partners -------------------------------- */

export type PartnerAction = "DISPATCH" | "RECEIVE" | "HANDOVER";

export async function advancePartnerOrder(
  partnerId: string,
  orderId: string,
  action: PartnerAction
) {
  const partner = await prisma.chainPartner.findUnique({
    where: { id: partnerId },
  });
  if (!partner || !partner.active) {
    throw new OrderError("Partner account is not active.", 403);
  }

  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: { legs: true, shipment: true },
  });
  if (!order) throw new OrderError("Order not found.", 404);

  const leg1 = order.legs.find((leg) => leg.seq === 1)!;
  const leg2 = order.legs.find((leg) => leg.seq === 2)!;
  const leg3 = order.legs.find((leg) => leg.seq === 3)!;

  if (partner.role === "SUPPLIER") {
    if (order.supplierId !== partner.id || action !== "DISPATCH") {
      throw new OrderError("That action does not belong to your role.", 403);
    }
    if (order.status === "PREFLIGHT_HOLD" || (order.riskLevel === "HIGH" && !order.preflightAck)) {
      throw new OrderError(
        "Pre-flight review is still open. Operations must release this order before dispatch.",
        409
      );
    }
    if (order.status !== "PLACED") {
      throw new OrderError("This order is not waiting for supplier dispatch.", 409);
    }

    const now = new Date();
    await prisma.$transaction([
      prisma.shipmentLeg.update({
        where: { id: leg1.id },
        data: {
          status: "IN_TRANSIT",
          departedAt: now,
          etaAt: new Date(now.getTime() + 8 * 60 * 60 * 1000),
        },
      }),
      prisma.order.update({
        where: { id: order.id },
        data: {
          status: "DISPATCHED",
          events: {
            create: {
              type: "LEG_DISPATCHED",
              title: `${partner.name} dispatched the parcel`,
              detail: `Line-haul to ${leg1.toLabel}`,
              actor: partner.name,
            },
          },
        },
      }),
    ]);

    publish({
      kind: "order",
      action: "advanced",
      orderId: order.id,
      orderNumber: order.orderNumber,
      riskLevel: order.riskLevel,
      detail: "Supplier dispatch",
      at: new Date().toISOString(),
    });
    return { status: "DISPATCHED" as const };
  }

  if (order.intermediaryId !== partner.id) {
    throw new OrderError("That order is not routed to your hub.", 403);
  }

  if (action === "RECEIVE") {
    if (order.status !== "DISPATCHED") {
      throw new OrderError("There is no inbound parcel to receive.", 409);
    }
    const now = new Date();
    await prisma.$transaction([
      prisma.shipmentLeg.update({
        where: { id: leg1.id },
        data: { status: "ARRIVED", arrivedAt: now },
      }),
      prisma.shipmentLeg.update({
        where: { id: leg2.id },
        data: { status: "IN_TRANSIT", departedAt: now },
      }),
      prisma.order.update({
        where: { id: order.id },
        data: {
          status: "AT_INTERMEDIARY",
          events: {
            create: {
              type: "LEG_ARRIVED",
              title: `Received at ${partner.name}`,
              detail: `Inbound scan complete · ${order.legs.find((l) => l.seq === 1)?.carrier}`,
              actor: partner.name,
            },
          },
        },
      }),
    ]);
    publish({
      kind: "order",
      action: "advanced",
      orderId: order.id,
      orderNumber: order.orderNumber,
      riskLevel: order.riskLevel,
      detail: "Received at hub",
      at: new Date().toISOString(),
    });
    return { status: "AT_INTERMEDIARY" as const };
  }

  if (action === "HANDOVER") {
    if (order.status !== "AT_INTERMEDIARY") {
      throw new OrderError("Receive the parcel at your hub first.", 409);
    }
    const rider = leg3.riderId
      ? await prisma.rider.findUnique({ where: { id: leg3.riderId } })
      : null;
    if (!rider) {
      throw new OrderError("No last-mile associate is assigned.", 503);
    }

    const now = new Date();
    await prisma.$transaction([
      prisma.shipmentLeg.update({
        where: { id: leg2.id },
        data: { status: "ARRIVED", arrivedAt: now },
      }),
      prisma.shipmentLeg.update({
        where: { id: leg3.id },
        data: { status: "IN_TRANSIT", departedAt: now, etaAt: order.promisedAt },
      }),
      prisma.shipment.update({
        where: { id: order.shipmentId! },
        data: { assignedRiderId: rider.id, status: "OUT_FOR_DELIVERY" },
      }),
      prisma.order.update({
        where: { id: order.id },
        data: {
          status: "OUT_FOR_DELIVERY",
          events: {
            create: {
              type: "HANDED_OVER",
              title: "Handed to the last-mile associate",
              detail: `${rider.name} (${rider.employeeId}) · delivery due ${order.promisedAt.toISOString().slice(0, 10)}`,
              actor: partner.name,
            },
          },
        },
      }),
    ]);

    publish({
      kind: "order",
      action: "advanced",
      orderId: order.id,
      orderNumber: order.orderNumber,
      riskLevel: order.riskLevel,
      detail: `Out for delivery with ${rider.name}`,
      at: new Date().toISOString(),
    });

    // Real OTP: try SMS, then WhatsApp, without holding up the handover.
    queueOtpDelivery(order.shipmentId!);
    return { status: "OUT_FOR_DELIVERY" as const };
  }

  throw new OrderError("Unknown partner action.", 400);
}

/* ----------------------------- Ops release ------------------------------- */

export async function releasePreflight(
  orderId: string,
  adminId: string,
  note: string,
  ip?: string
) {
  const order = await prisma.order.findUnique({ where: { id: orderId } });
  if (!order) throw new OrderError("Order not found.", 404);
  if (order.status !== "PREFLIGHT_HOLD") {
    throw new OrderError("This order is not on a pre-flight hold.", 409);
  }

  await prisma.order.update({
    where: { id: order.id },
    data: {
      status: "PLACED",
      preflightAck: true,
      preflightNote: note,
      events: {
        create: {
          type: "PREFLIGHT_RELEASED",
          title: "Pre-flight review cleared",
          detail: note || "Released to the supplier.",
          actor: "Operations",
        },
      },
    },
  });

  await logAudit({
    actorId: adminId,
    action: "ORDER_PREFLIGHT_RELEASE",
    entity: "Order",
    entityId: order.id,
    before: { status: order.status, risk: order.riskLevel },
    after: { status: "PLACED", note },
    ip,
  });

  publish({
    kind: "order",
    action: "released",
    orderId: order.id,
    orderNumber: order.orderNumber,
    riskLevel: order.riskLevel,
    detail: "Pre-flight review cleared",
    at: new Date().toISOString(),
  });
}

/* ------------------------- Last-mile sync --------------------------------- */

/** Called by the rider status route after a verdict is recorded. */
export async function syncOrderAfterRiderScan(
  shipmentId: string,
  type: string,
  verdict: string,
  reason: string
) {
  const order = await prisma.order.findUnique({
    where: { shipmentId },
    include: { legs: { orderBy: { seq: "asc" } } },
  });
  if (!order) return;

  const leg3 = order.legs.find((leg) => leg.seq === 3);

  if (verdict === "ACCEPTED" && type === "DELIVERED") {
    const now = new Date();
    await prisma.$transaction([
      ...(leg3
        ? [
            prisma.shipmentLeg.update({
              where: { id: leg3.id },
              data: { status: "DELIVERED", arrivedAt: now },
            }),
          ]
        : []),
      prisma.order.update({
        where: { id: order.id },
        data: {
          status: "DELIVERED",
          deliveredAt: now,
          events: {
            create: {
              type: "DELIVERED",
              title: "Delivered and verified at the doorstep",
              detail: "Last-mile scan passed every validation check.",
              actor: "Last-mile associate",
            },
          },
        },
      }),
    ]);

    publish({
      kind: "order",
      action: "delivered",
      orderId: order.id,
      orderNumber: order.orderNumber,
      riskLevel: order.riskLevel,
      detail: "Delivered",
      at: now.toISOString(),
    });
    return;
  }

  if (verdict === "ACCEPTED" && type === "UNDELIVERED") {
    await prisma.order.update({
      where: { id: order.id },
      data: {
        events: {
          create: {
            type: "DELIVERY_EXCEPTION",
            title: "Delivery attempt failed",
            detail: reason,
            actor: "Last-mile associate",
          },
        },
      },
    });
    if (leg3) {
      await prisma.shipmentLeg.update({
        where: { id: leg3.id },
        data: { status: "EXCEPTION", note: reason },
      });
    }
    publish({
      kind: "order",
      action: "exception",
      orderId: order.id,
      orderNumber: order.orderNumber,
      riskLevel: order.riskLevel,
      detail: "Delivery attempt failed",
      at: new Date().toISOString(),
    });
    return;
  }

  if (verdict !== "ACCEPTED") {
    await prisma.order.update({
      where: { id: order.id },
      data: {
        events: {
          create: {
            type: "VALIDATION_HELD",
            title: `Scan ${verdict.toLowerCase()} by the validation pipeline`,
            detail: reason,
            actor: "Validation pipeline",
          },
        },
      },
    });
    publish({
      kind: "order",
      action: "exception",
      orderId: order.id,
      orderNumber: order.orderNumber,
      riskLevel: order.riskLevel,
      detail: `Scan ${verdict.toLowerCase()}`,
      at: new Date().toISOString(),
    });
  }
}
