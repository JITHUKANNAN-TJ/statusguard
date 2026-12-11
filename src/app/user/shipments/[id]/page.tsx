import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { requireAdmin } from "@/lib/guards";
import { prisma } from "@/lib/prisma";
import { getProvider } from "@/lib/whatsapp";
import {
  ExceptionStatusBadge,
  StatusBadge,
  VerdictBadge,
} from "@/components/badges";
import { formatDateTime } from "@/lib/format";
import WhatsAppConfirm from "@/components/whatsapp-confirm";

export const metadata = { title: "Shipment timeline" };

export default function ShipmentDetailPage(
  props: PageProps<"/user/shipments/[id]">
) {
  return (
    <Suspense
      fallback={<div className="card h-[500px] animate-pulse bg-slate-100/70" />}
    >
      <ShipmentDetail params={props.params} />
    </Suspense>
  );
}

async function ShipmentDetail({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireAdmin();
  const { id } = await params;

  const shipment = await prisma.shipment.findUnique({
    where: { id },
    include: {
      assignedRider: true,
      statusEvents: {
        orderBy: { timestamp: "asc" },
        include: { rider: { select: { name: true, employeeId: true } } },
      },
      exceptions: { orderBy: { createdAt: "desc" } },
      confirmations: { orderBy: { createdAt: "desc" } },
      whatsappMessages: { orderBy: { createdAt: "asc" }, take: 60 },
    },
  });

  if (!shipment) notFound();
  const whatsappProvider = getProvider();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link
            href="/user/shipments"
            className="text-sm font-medium text-slate-500 hover:text-slate-700"
          >
            ← Shipments
          </Link>
          <h1 className="mt-1 font-mono text-2xl font-bold tracking-tight text-slate-900">
            {shipment.trackingId}
          </h1>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-slate-600">
            <StatusBadge status={shipment.status} />
            <span>{shipment.consigneeName}</span>
            <span className="text-slate-300">·</span>
            <span>{shipment.address}</span>
          </div>
        </div>
        <div className="text-right text-sm text-slate-500">
          <p>
            Rider:{" "}
            <span className="font-medium text-slate-800">
              {shipment.assignedRider?.name ?? "Unassigned"}
            </span>
          </p>
          <p className="font-mono text-xs">
            OTP: {shipment.otpVerified ? "verified ✓" : shipment.otp}
          </p>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Timeline */}
        <div className="card p-5 lg:col-span-2">
          <h2 className="font-semibold text-slate-900">Status timeline</h2>
          <ol className="mt-4 space-y-0">
            {shipment.statusEvents.map((event, i) => (
              <li key={event.id} className="relative flex gap-4 pb-6 last:pb-0">
                {i < shipment.statusEvents.length - 1 && (
                  <span className="absolute left-[7px] top-6 h-full w-px bg-slate-200" />
                )}
                <span
                  className={`relative mt-1.5 h-3.5 w-3.5 shrink-0 rounded-full ring-4 ring-white ${
                    event.verdict === "ACCEPTED"
                      ? "bg-emerald-500"
                      : event.verdict === "REVIEW"
                        ? "bg-amber-500"
                        : "bg-rose-500"
                  }`}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-slate-900">
                      {event.type.replace(/_/g, " ")}
                    </span>
                    <VerdictBadge verdict={event.verdict} />
                    <span className="text-xs text-slate-400">
                      {event.rider.name} · {event.rider.employeeId}
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-slate-600">{event.reason}</p>
                  <p className="mt-1 font-mono text-xs text-slate-400">
                    {Math.round(event.distanceMeters)} m from address · score{" "}
                    {event.anomalyScore} ·{" "}
                    {formatDateTime(event.timestamp)}
                  </p>
                </div>
              </li>
            ))}
            {shipment.statusEvents.length === 0 && (
              <li className="text-sm text-slate-400">
                No status events recorded yet.
              </li>
            )}
          </ol>
        </div>

        <div className="space-y-6">
          {/* Exceptions */}
          <div className="card p-5">
            <h2 className="font-semibold text-slate-900">Exceptions</h2>
            <ul className="mt-3 space-y-3">
              {shipment.exceptions.length === 0 && (
                <li className="text-sm text-slate-400">None raised.</li>
              )}
              {shipment.exceptions.map((ex) => (
                <li
                  key={ex.id}
                  className="rounded-lg border border-slate-200 p-3.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                      {ex.type.replace(/_/g, " ")}
                    </span>
                    <ExceptionStatusBadge status={ex.status} />
                  </div>
                  <p className="mt-1.5 text-sm text-slate-600">{ex.detail}</p>
                </li>
              ))}
            </ul>
          </div>

          {/* Customer confirmations */}
          <div className="card p-5">
            <h2 className="font-semibold text-slate-900">
              Customer confirmations
            </h2>
            <ul className="mt-3 space-y-2.5">
              {shipment.confirmations.length === 0 && (
                <li className="text-sm text-slate-400">
                  No customer confirmations yet.
                </li>
              )}
              {shipment.confirmations.map((c) => (
                <li
                  key={c.id}
                  className="rounded-lg bg-slate-50 px-3.5 py-2.5 text-sm"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-700">
                      {c.response.replace(/_/g, " ")}
                    </span>
                    <span
                      className={`text-xs font-semibold ${c.agreed ? "text-emerald-600" : "text-rose-600"}`}
                    >
                      {c.agreed ? "agrees" : "mismatch"}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-slate-400">
                    <span>
                      {c.channel === "WHATSAPP" ? "WhatsApp" : "Web chatbot"}
                    </span>
                    <span>{formatDateTime(c.createdAt)}</span>
                  </div>
                </li>
              ))}
            </ul>
            <Link
              href={`/confirm/${shipment.trackingId}`}
              className="mt-4 block rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-center text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Open chatbot as customer →
            </Link>
          </div>

          {/* WhatsApp channel */}
          <WhatsAppConfirm
            shipmentId={shipment.id}
            consigneePhone={shipment.consigneePhone}
            configured={whatsappProvider !== null}
            provider={whatsappProvider}
            thread={shipment.whatsappMessages.map((m) => ({
              id: m.id,
              direction: m.direction,
              kind: m.kind,
              body: m.body,
              createdAt: m.createdAt.toISOString(),
            }))}
          />
        </div>
      </div>
    </div>
  );
}
