/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { prisma } from "@/lib/prisma";
import PublicShell from "@/components/public-shell";
import TrackLookup from "@/components/track-lookup";
import TrackRefresh from "@/components/track-refresh";
import OtpCard from "@/components/otp-card";
import { OrderStatusBadge, RiskBadge } from "@/components/badges";
import { formatDateTime, formatMoney } from "@/lib/format";
import {
  LEG_STATUS_META,
  ORDER_STEPS,
  RISK_META,
  orderStepIndex,
} from "@/lib/order-status";
import type { RiskFlag } from "@/lib/risk";
import { AlertTriangle, CheckCircle, Clock, MapPin } from "@/components/icons";

export const metadata = { title: "Order tracking" };

export default function TrackOrderPage(
  props: PageProps<"/track/[orderNumber]">
) {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
          <div className="card h-[420px] animate-pulse bg-slate-100/70" />
        </div>
      }
    >
      <TrackOrder params={props.params} />
    </Suspense>
  );
}

async function TrackOrder({
  params,
}: {
  params: Promise<{ orderNumber: string }>;
}) {
  await connection();
  const { orderNumber: raw } = await params;
  const orderNumber = decodeURIComponent(raw).trim().toUpperCase();

  const order = await prisma.order.findUnique({
    where: { orderNumber },
    include: {
      items: { include: { product: { select: { name: true, sku: true } } } },
      legs: {
        orderBy: { seq: "asc" },
        include: {
          rider: { select: { name: true, employeeId: true } },
        },
      },
      events: { orderBy: { createdAt: "desc" } },
      shipment: true,
      supplier: { select: { name: true } },
      intermediary: { select: { name: true } },
    },
  });

  if (!order) {
    return (
      <PublicShell active="/track">
        <section className="mx-auto max-w-3xl px-4 py-16 sm:px-6 sm:py-24">
          <div className="text-center">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              Order not found
            </h1>
            <p className="mt-2 text-sm text-slate-500">
              Check the order number and try again.
            </p>
          </div>
          <TrackLookup defaultValue={orderNumber} />
          <p className="mt-6 text-center text-sm text-slate-400">
            <Link href="/store" className="underline hover:text-slate-700">
              Return to the storefront
            </Link>
          </p>
        </section>
      </PublicShell>
    );
  }

  // Latest proof-of-delivery photo attached to the shipment's scan events.
  let deliveryPhoto: {
    photoUrl: string;
    type: string;
    timestamp: Date;
  } | null = null;
  if (order.shipment) {
    const found = await prisma.statusEvent.findFirst({
      where: { shipmentId: order.shipment.id, photoUrl: { not: null } },
      orderBy: { timestamp: "desc" },
      select: { photoUrl: true, type: true, timestamp: true },
    });
    if (found?.photoUrl) {
      deliveryPhoto = {
        photoUrl: found.photoUrl,
        type: found.type,
        timestamp: found.timestamp,
      };
    }
  }

  let flags: RiskFlag[] = [];
  try {
    const parsed = JSON.parse(order.riskFlags) as RiskFlag[];
    if (Array.isArray(parsed)) flags = parsed;
  } catch {
    flags = [];
  }

  const step = orderStepIndex(order.status);
  const active = !["DELIVERED", "CANCELLED"].includes(order.status);
  const lastLeg = order.legs.find((leg) => leg.seq === 3);
  const riskMeta = RISK_META[order.riskLevel];

  return (
    <PublicShell active="/track">
      <TrackRefresh active={active} />
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
        <Link
          href="/track"
          className="text-sm font-medium text-slate-500 hover:text-slate-800"
        >
          ← Track another order
        </Link>

        <div className="mt-3 flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="font-mono text-2xl font-bold tracking-tight text-slate-900">
                {order.orderNumber}
              </h1>
              <OrderStatusBadge status={order.status} />
              <RiskBadge level={order.riskLevel} score={order.riskScore} />
            </div>
            <p className="mt-1.5 text-sm text-slate-500">
              Placed {formatDateTime(order.placedAt)} · Promised{" "}
              {formatDateTime(order.promisedAt)} · {order.city}
            </p>
          </div>
          <div className="text-right">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Order total
            </p>
            <p className="text-xl font-bold tracking-tight text-slate-900">
              {formatMoney(order.totalCents)}
            </p>
            {order.shipment && (
              <p className="mt-0.5 font-mono text-xs text-slate-400">
                {order.shipment.trackingId}
              </p>
            )}
          </div>
        </div>

        {order.status === "PREFLIGHT_HOLD" && (
          <div className="mt-6 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3.5">
            <p className="flex items-center gap-2 text-sm font-semibold text-amber-900">
              <AlertTriangle className="h-4 w-4" />
              Pre-flight review in progress
            </p>
            <p className="mt-1 pl-6 text-sm text-amber-800">
              Operations is checking the delivery details. The supplier cannot
              dispatch until the review is cleared.
            </p>
          </div>
        )}

        {order.status !== "PREFLIGHT_HOLD" && order.preflightAck && (
          <div className="mt-6 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3.5">
            <p className="flex items-center gap-2 text-sm font-semibold text-emerald-900">
              <CheckCircle className="h-4 w-4" />
              Pre-flight review cleared
            </p>
            {order.preflightNote && (
              <p className="mt-1 pl-6 text-sm text-emerald-800">
                {order.preflightNote}
              </p>
            )}
          </div>
        )}

        {/* Progress */}
        <div className="card mt-6 p-5 sm:p-6">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-semibold text-slate-900">Chain progress</h2>
            {active && (
              <span className="flex items-center gap-1.5 text-xs font-medium text-slate-400">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-brand-500" />
                Updates automatically
              </span>
            )}
          </div>
          <ol className="mt-5 flex items-start justify-between gap-1">
            {ORDER_STEPS.map((item, index) => {
              const done = index < step || order.status === "DELIVERED";
              const current =
                index === step && order.status !== "DELIVERED";
              return (
                <li
                  key={item.status}
                  className="flex min-w-0 flex-1 flex-col items-center text-center"
                >
                  <div className="flex w-full items-center">
                    <span
                      className={`h-px flex-1 ${index === 0 ? "bg-transparent" : done || current ? "bg-brand-300" : "bg-slate-200"}`}
                    />
                    <span
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ring-2 ${
                        done
                          ? "bg-brand-700 text-white ring-brand-700"
                          : current
                            ? order.status === "PREFLIGHT_HOLD"
                              ? "bg-amber-500 text-white ring-amber-200"
                              : "bg-brand-50 text-brand-700 ring-brand-200"
                            : "bg-white text-slate-400 ring-slate-200"
                      }`}
                    >
                      {done ? "✓" : index + 1}
                    </span>
                    <span
                      className={`h-px flex-1 ${index === ORDER_STEPS.length - 1 ? "bg-transparent" : done ? "bg-brand-300" : "bg-slate-200"}`}
                    />
                  </div>
                  <p
                    className={`mt-2 text-[11px] font-semibold leading-tight sm:text-xs ${
                      done || current ? "text-slate-900" : "text-slate-400"
                    }`}
                  >
                    {item.label}
                  </p>
                  <p className="mt-0.5 hidden text-[10px] text-slate-400 sm:block">
                    {item.detail}
                  </p>
                </li>
              );
            })}
          </ol>
        </div>

        <div className="mt-6 grid gap-6 lg:grid-cols-3">
          <div className="space-y-6 lg:col-span-2">
            {/* Legs */}
            <div className="card p-5 sm:p-6">
              <h2 className="font-semibold text-slate-900">Shipment chain</h2>
              <ul className="mt-4 space-y-3">
                {order.legs.map((leg) => {
                  const meta = LEG_STATUS_META[leg.status];
                  return (
                    <li
                      key={leg.id}
                      className="rounded-xl border border-slate-200 p-4"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="flex items-start gap-3">
                          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-50 text-xs font-bold text-brand-700">
                            {leg.seq}
                          </span>
                          <div>
                            <p className="text-sm font-semibold text-slate-900">
                              {leg.carrier}
                            </p>
                            <p className="mt-0.5 text-xs text-slate-500">
                              {leg.fromLabel} → {leg.toLabel}
                            </p>
                          </div>
                        </div>
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${
                            meta?.badge ??
                            "bg-slate-50 text-slate-600 ring-slate-200"
                          }`}
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${meta?.dot ?? "bg-slate-400"}`}
                          />
                          {meta?.label ?? leg.status}
                        </span>
                      </div>
                      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 pl-10 text-[11px] text-slate-400">
                        {leg.departedAt && (
                          <span>Departed {formatDateTime(leg.departedAt)}</span>
                        )}
                        {leg.arrivedAt && (
                          <span>Arrived {formatDateTime(leg.arrivedAt)}</span>
                        )}
                        {!leg.arrivedAt && leg.etaAt && (
                          <span>ETA {formatDateTime(leg.etaAt)}</span>
                        )}
                        {leg.note && <span>{leg.note}</span>}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>

            {/* Activity */}
            <div className="card p-5 sm:p-6">
              <h2 className="font-semibold text-slate-900">Activity</h2>
              <ol className="mt-4">
                {order.events.map((event, index) => (
                  <li key={event.id} className="relative flex gap-3.5 pb-5 last:pb-0">
                    {index < order.events.length - 1 && (
                      <span className="absolute left-[5px] top-4 h-full w-px bg-slate-200" />
                    )}
                    <span className="relative mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-brand-500 ring-4 ring-white" />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                        <p className="text-sm font-semibold text-slate-900">
                          {event.title}
                        </p>
                        <p className="text-[11px] text-slate-400">
                          {formatDateTime(event.createdAt)}
                        </p>
                      </div>
                      {event.detail && (
                        <p className="mt-0.5 text-sm leading-relaxed text-slate-500">
                          {event.detail}
                        </p>
                      )}
                      <p className="mt-0.5 text-[11px] text-slate-400">
                        {event.actor}
                      </p>
                    </div>
                  </li>
                ))}
                {order.events.length === 0 && (
                  <li className="text-sm text-slate-400">
                    No chain activity recorded yet.
                  </li>
                )}
              </ol>
            </div>
          </div>

          <div className="space-y-6">
            <OtpCard
              orderNumber={order.orderNumber}
              code={order.shipment?.otp ?? ""}
              status={order.status}
              verified={order.shipment?.otpVerified ?? false}
              channel={order.shipment?.otpChannel ?? null}
              sentAt={
                order.shipment?.otpSentAt
                  ? formatDateTime(order.shipment.otpSentAt)
                  : null
              }
              deliveryFailed={Boolean(order.shipment?.otpError)}
            />

            {/* Delivery */}
            <section className="card p-5">
              <h2 className="font-semibold text-slate-900">Delivery details</h2>
              <div className="mt-3 space-y-1.5 text-sm text-slate-600">
                <p className="font-medium text-slate-900">{order.customerName}</p>
                <p>{order.address}</p>
                {order.landmark && (
                  <p className="text-slate-500">{order.landmark}</p>
                )}
                <p>
                  {order.city} · {order.pincode}
                </p>
              </div>
              <div className="mt-3 border-t border-slate-100 pt-3 text-xs text-slate-500">
                <p className="flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5 text-slate-400" />
                  {order.supplier.name} → {order.intermediary.name}
                </p>
                {lastLeg?.rider && (
                  <p className="mt-1">
                    Last-mile associate: {lastLeg.rider.name} (
                    {lastLeg.rider.employeeId})
                  </p>
                )}
              </div>
              {deliveryPhoto?.photoUrl && (
                <div className="mt-3 border-t border-slate-100 pt-3">
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Proof of delivery
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    {deliveryPhoto.type.replace(/_/g, " ")} ·{" "}
                    {formatDateTime(deliveryPhoto.timestamp)}
                  </p>
                  <a
                    href={deliveryPhoto.photoUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-2 block"
                  >
                    <img
                      src={deliveryPhoto.photoUrl}
                      alt="Proof of delivery photo"
                      className="h-44 w-full rounded-lg border border-slate-200 object-cover"
                    />
                  </a>
                </div>
              )}
            </section>

            {/* Pre-flight */}
            <section className="card p-5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-semibold text-slate-900">Pre-flight check</h2>
                {riskMeta && (
                  <span
                    className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-bold ring-1 ring-inset ${riskMeta.badge}`}
                  >
                    {riskMeta.label} · {order.riskScore}/100
                  </span>
                )}
              </div>
              <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-100">
                <div
                  className={`h-full rounded-full ${riskMeta?.bar ?? "bg-slate-400"}`}
                  style={{ width: `${Math.max(order.riskScore, 3)}%` }}
                />
              </div>

              {flags.length === 0 ? (
                <p className="mt-3 flex items-start gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
                  <CheckCircle className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  No risk findings. The order cleared pre-flight.
                </p>
              ) : (
                <ul className="mt-3 space-y-2">
                  {flags.map((flag) => (
                    <li key={flag.code} className="rounded-lg bg-slate-50 p-2.5">
                      <p className="flex items-start gap-1.5 text-xs font-semibold text-slate-800">
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
                        {flag.label}
                      </p>
                      <p className="mt-1 pl-5 text-[11px] leading-relaxed text-slate-500">
                        {flag.action}
                      </p>
                    </li>
                  ))}
                </ul>
              )}

              {order.preflightNote && (
                <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
                  <span className="font-semibold text-slate-700">
                    Operations note:
                  </span>{" "}
                  {order.preflightNote}
                </p>
              )}

              <p className="mt-3 flex items-start gap-1.5 text-[11px] leading-relaxed text-slate-400">
                <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                Estimated delivery {formatDateTime(order.promisedAt)}
              </p>
            </section>
          </div>
        </div>

        <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-6 text-sm text-slate-500">
          <p>
            Items:{" "}
            {order.items
              .map((item) => `${item.quantity}× ${item.product.name}`)
              .join(", ")}
          </p>
          <div className="flex gap-4">
            <Link href="/store" className="font-medium text-brand-700 hover:text-brand-900">
              Continue shopping
            </Link>
            <a
              href="mailto:support@statusguard.io"
              className="hover:text-slate-800"
            >
              Get help
            </a>
          </div>
        </div>
      </div>
    </PublicShell>
  );
}
