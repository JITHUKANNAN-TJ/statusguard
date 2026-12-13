import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { requireAdmin } from "@/lib/guards";
import { prisma } from "@/lib/prisma";
import { OrderStatusBadge, RiskBadge } from "@/components/badges";
import ReleasePreflightForm from "@/components/release-preflight-form";
import { formatDateTime, formatMoney } from "@/lib/format";
import { LEG_STATUS_META } from "@/lib/order-status";
import type { RiskFlag } from "@/lib/risk";
import { AlertTriangle, ArrowRight, CheckCircle } from "@/components/icons";

export const metadata = { title: "Order detail" };

export default function OrderDetailPage(
  props: PageProps<"/user/orders/[id]">
) {
  return (
    <Suspense fallback={<div className="card h-[520px] animate-pulse bg-slate-100/70" />}>
      <OrderDetail params={props.params} />
    </Suspense>
  );
}

async function OrderDetail({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireAdmin();
  const { id } = await params;

  const order = await prisma.order.findUnique({
    where: { id },
    include: {
      items: { include: { product: true } },
      legs: {
        orderBy: { seq: "asc" },
        include: { rider: { select: { name: true, employeeId: true } } },
      },
      events: { orderBy: { createdAt: "desc" } },
      shipment: true,
      supplier: true,
      intermediary: true,
    },
  });

  if (!order) notFound();

  let flags: RiskFlag[] = [];
  try {
    const parsed = JSON.parse(order.riskFlags) as RiskFlag[];
    if (Array.isArray(parsed)) flags = parsed;
  } catch {
    flags = [];
  }

  const itemUnits = order.items.reduce((sum, item) => sum + item.quantity, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link
            href="/user/orders"
            className="text-sm font-medium text-slate-500 hover:text-slate-700"
          >
            ← Orders
          </Link>
          <div className="mt-1 flex flex-wrap items-center gap-2.5">
            <h1 className="font-mono text-2xl font-bold tracking-tight text-slate-900">
              {order.orderNumber}
            </h1>
            <OrderStatusBadge status={order.status} />
            <RiskBadge level={order.riskLevel} score={order.riskScore} />
          </div>
          <p className="mt-1.5 text-sm text-slate-500">
            Placed {formatDateTime(order.placedAt)} · Promised{" "}
            {formatDateTime(order.promisedAt)} · {formatMoney(order.totalCents)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href={`/track/${order.orderNumber}`}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50"
          >
            Customer tracking
            <ArrowRight className="h-4 w-4" />
          </Link>
          {order.shipment && (
            <Link
              href={`/user/shipments/${order.shipment.id}`}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50"
            >
              Last-mile shipment
            </Link>
          )}
        </div>
      </div>

      {order.status === "PREFLIGHT_HOLD" && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-5">
          <p className="flex items-center gap-2 font-semibold text-amber-900">
            <AlertTriangle className="h-4.5 w-4.5" />
            Pre-flight hold — supplier dispatch is blocked
          </p>
          <p className="mt-1 text-sm text-amber-800">
            Resolve the findings below with the customer, then release the order.
          </p>
          <ReleasePreflightForm orderId={order.id} />
        </div>
      )}

      {order.status !== "PREFLIGHT_HOLD" && order.preflightAck && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-5">
          <p className="flex items-center gap-2 font-semibold text-emerald-900">
            <CheckCircle className="h-4.5 w-4.5" />
            Pre-flight review cleared
          </p>
          {order.preflightNote && (
            <p className="mt-1 text-sm text-emerald-800">{order.preflightNote}</p>
          )}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <div className="card p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-semibold text-slate-900">Chain</h2>
              <span className="text-xs text-slate-400">
                {itemUnits} {itemUnits === 1 ? "unit" : "units"}
              </span>
            </div>
            <ul className="mt-4 space-y-3">
              {order.legs.map((leg) => {
                const meta = LEG_STATUS_META[leg.status];
                return (
                  <li key={leg.id} className="rounded-xl border border-slate-200 p-4">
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
                          {leg.rider && (
                            <p className="mt-0.5 text-xs text-slate-400">
                              {leg.rider.name} · {leg.rider.employeeId}
                            </p>
                          )}
                        </div>
                      </div>
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${meta?.badge ?? "bg-slate-50 text-slate-600 ring-slate-200"}`}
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
                      {leg.etaAt && !leg.arrivedAt && (
                        <span>ETA {formatDateTime(leg.etaAt)}</span>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>

          <div className="card p-5">
            <h2 className="font-semibold text-slate-900">Order items</h2>
            <ul className="mt-3 divide-y divide-slate-100">
              {order.items.map((item) => (
                <li key={item.id} className="flex items-start justify-between gap-3 py-3">
                  <div>
                    <p className="text-sm font-medium text-slate-800">
                      {item.product.name}
                    </p>
                    <p className="text-xs text-slate-400">
                      {item.product.sku} · {item.quantity} ×{" "}
                      {formatMoney(item.unitPriceCents)}
                      {item.product.fragile && " · fragile"}
                    </p>
                  </div>
                  <span className="text-sm font-semibold text-slate-900">
                    {formatMoney(item.unitPriceCents * item.quantity)}
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <div className="card p-5">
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
                      <p className="mt-0.5 text-sm text-slate-500">{event.detail}</p>
                    )}
                    <p className="mt-0.5 text-[11px] text-slate-400">{event.actor}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </div>

        <div className="space-y-6">
          <div className="card p-5">
            <h2 className="font-semibold text-slate-900">Pre-flight findings</h2>
            <p className="mt-1 text-xs text-slate-400">
              Score {order.riskScore}/100 · {order.riskLevel}
            </p>
            {flags.length === 0 ? (
              <p className="mt-3 flex items-start gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
                <CheckCircle className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                No findings. The order cleared pre-flight.
              </p>
            ) : (
              <ul className="mt-3 space-y-2">
                {flags.map((flag) => (
                  <li key={flag.code} className="rounded-lg bg-slate-50 p-3">
                    <p className="flex items-start gap-1.5 text-xs font-semibold text-slate-800">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
                      {flag.label}
                    </p>
                    <p className="mt-1 pl-5 text-[11px] leading-relaxed text-slate-500">
                      {flag.detail}
                    </p>
                    <p className="mt-1 pl-5 text-[11px] font-medium text-slate-600">
                      {flag.action}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="card p-5">
            <h2 className="font-semibold text-slate-900">Customer</h2>
            <div className="mt-3 space-y-1.5 text-sm text-slate-600">
              <p className="font-medium text-slate-900">{order.customerName}</p>
              <p>{order.customerPhone}</p>
              <p>{order.address}</p>
              {order.landmark && <p className="text-slate-500">{order.landmark}</p>}
              <p>
                {order.city} · {order.pincode}
              </p>
            </div>
          </div>

          <div className="card p-5">
            <h2 className="font-semibold text-slate-900">Routing</h2>
            <dl className="mt-3 space-y-2 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="text-slate-500">Supplier</dt>
                <dd className="text-right font-medium text-slate-800">
                  {order.supplier.name}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-slate-500">Hub</dt>
                <dd className="text-right font-medium text-slate-800">
                  {order.intermediary.name}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-slate-500">Shipment</dt>
                <dd className="font-mono text-xs text-slate-700">
                  {order.shipment?.trackingId ?? "—"}
                </dd>
              </div>
              <div className="flex justify-between gap-3 border-t border-slate-100 pt-2">
                <dt className="text-slate-500">Order value</dt>
                <dd className="font-semibold text-slate-900">
                  {formatMoney(order.totalCents)}
                </dd>
              </div>
            </dl>
          </div>
        </div>
      </div>
    </div>
  );
}
