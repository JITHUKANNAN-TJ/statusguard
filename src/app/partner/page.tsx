import { Suspense } from "react";
import { connection } from "next/server";
import { getPartnerSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import PublicShell from "@/components/public-shell";
import PartnerConsole from "@/components/partner-console";
import type { PartnerOrder } from "@/components/partner-console";

export const metadata = { title: "Partner portal" };

export default function PartnerPage() {
  return (
    <PublicShell active="/partner">
      <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
        <Suspense
          fallback={
            <div className="card h-[320px] animate-pulse bg-slate-100/70" />
          }
        >
          <PartnerView />
        </Suspense>
      </div>
    </PublicShell>
  );
}

async function PartnerView() {
  await connection();
  const partner = await getPartnerSession();

  if (!partner) {
    return (
      <div className="mx-auto max-w-md">
        <div className="text-center">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Partner portal
          </h1>
          <p className="mt-2 text-sm text-slate-500">
            Sign in with your supplier or hub code to move your leg of the
            chain. Credentials are issued by StatusGuard operations.
          </p>
        </div>
        <PartnerConsole mode="login" />
      </div>
    );
  }

  const where =
    partner.role === "SUPPLIER"
      ? { supplierId: partner.id }
      : { intermediaryId: partner.id };

  const orders = await prisma.order.findMany({
    where,
    orderBy: { placedAt: "desc" },
    take: 30,
    include: {
      items: {
        include: { product: { select: { name: true } } },
      },
      legs: { orderBy: { seq: "asc" } },
      shipment: { select: { trackingId: true } },
    },
  });

  const serialized: PartnerOrder[] = orders.map((order) => ({
    id: order.id,
    orderNumber: order.orderNumber,
    customerName: order.customerName,
    city: order.city,
    totalCents: order.totalCents,
    status: order.status,
    riskLevel: order.riskLevel,
    riskScore: order.riskScore,
    promisedAt: order.promisedAt.toISOString(),
    trackingId: order.shipment?.trackingId ?? null,
    items: order.items.map((item) => ({
      name: item.product.name,
      quantity: item.quantity,
    })),
    legs: order.legs.map((leg) => ({
      seq: leg.seq,
      fromLabel: leg.fromLabel,
      toLabel: leg.toLabel,
      status: leg.status,
    })),
  }));

  return (
    <PartnerConsole
      mode="dashboard"
      partner={{
        name: partner.name,
        code: partner.code,
        role: partner.role,
        city: partner.city,
      }}
      orders={serialized}
    />
  );
}
