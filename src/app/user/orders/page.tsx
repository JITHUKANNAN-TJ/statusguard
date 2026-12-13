import Link from "next/link";
import { Suspense } from "react";
import { requireAdmin } from "@/lib/guards";
import { prisma } from "@/lib/prisma";
import { OrderStatusBadge, RiskBadge, StatCard } from "@/components/badges";
import { formatDateTime, formatMoney } from "@/lib/format";
import { ArrowRight, ShieldCheck } from "@/components/icons";

export const metadata = { title: "Orders" };

export default function OrdersPage() {
  return (
    <Suspense fallback={<div className="card h-[460px] animate-pulse bg-slate-100/70" />}>
      <Orders />
    </Suspense>
  );
}

async function Orders() {
  await requireAdmin();

  const orders = await prisma.order.findMany({
    orderBy: { placedAt: "desc" },
    take: 60,
    include: {
      items: {
        select: { quantity: true, product: { select: { name: true } } },
      },
      supplier: { select: { name: true } },
      intermediary: { select: { name: true } },
    },
  });

  const holds = orders.filter((order) => order.status === "PREFLIGHT_HOLD").length;
  const active = orders.filter(
    (order) => !["DELIVERED", "CANCELLED"].includes(order.status)
  ).length;
  const delivered = orders.filter((order) => order.status === "DELIVERED").length;
  const value = orders.reduce((sum, order) => sum + order.totalCents, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Marketplace orders
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Every public order, from pre-flight risk check to verified doorstep
            handover.
          </p>
        </div>
        <Link
          href="/store"
          className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50"
        >
          Open storefront
          <ArrowRight className="h-4 w-4" />
        </Link>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Pre-flight holds"
          value={holds}
          hint="Blocked until operations releases"
          accent={holds > 0 ? "text-amber-600" : "text-slate-900"}
          icon={<ShieldCheck className="h-5 w-5 text-amber-500" />}
        />
        <StatCard label="Active chain" value={active} hint="Dispatched, not delivered" />
        <StatCard
          label="Delivered"
          value={delivered}
          hint="OTP-verified handovers"
          accent="text-emerald-600"
        />
        <StatCard label="Order value" value={formatMoney(value)} hint="Last 60 orders" />
      </div>

      <div className="card overflow-hidden">
        <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-5 py-4">
          <h2 className="font-semibold text-slate-900">Recent orders</h2>
          <span className="text-xs text-slate-400">{orders.length} shown</span>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/70 text-left text-xs uppercase tracking-wide text-slate-500">
                <th className="px-5 py-2.5 font-semibold">Order</th>
                <th className="px-4 py-2.5 font-semibold">Customer</th>
                <th className="px-4 py-2.5 font-semibold">Items</th>
                <th className="px-4 py-2.5 font-semibold">Value</th>
                <th className="px-4 py-2.5 font-semibold">Pre-flight</th>
                <th className="px-4 py-2.5 font-semibold">Status</th>
                <th className="px-4 py-2.5 font-semibold">Placed</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {orders.map((order) => (
                <tr key={order.id} className="hover:bg-slate-50/70">
                  <td className="whitespace-nowrap px-5 py-3">
                    <Link
                      href={`/user/orders/${order.id}`}
                      className="font-mono font-semibold text-slate-900 hover:text-brand-700"
                    >
                      {order.orderNumber}
                    </Link>
                    <p className="mt-0.5 text-[11px] text-slate-400">
                      {order.supplier.name} → {order.intermediary.name}
                    </p>
                  </td>
                  <td className="px-4 py-3">
                    <p className="font-medium text-slate-800">{order.customerName}</p>
                    <p className="text-xs text-slate-400">
                      {order.city} · {order.pincode}
                    </p>
                  </td>
                  <td className="px-4 py-3 text-slate-600">
                    <p className="max-w-[200px] truncate">
                      {order.items
                        .map((item) => `${item.quantity}× ${item.product.name}`)
                        .join(", ")}
                    </p>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 font-medium text-slate-800">
                    {formatMoney(order.totalCents)}
                  </td>
                  <td className="px-4 py-3">
                    <RiskBadge level={order.riskLevel} score={order.riskScore} />
                  </td>
                  <td className="px-4 py-3">
                    <OrderStatusBadge status={order.status} />
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-500">
                    {formatDateTime(order.placedAt)}
                  </td>
                </tr>
              ))}
              {orders.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-5 py-12 text-center text-sm text-slate-400">
                    No orders yet. Place one from the storefront.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
