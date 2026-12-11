import Link from "next/link";
import { Suspense } from "react";
import { requireAdmin } from "@/lib/guards";
import { prisma } from "@/lib/prisma";
import MapView from "@/components/map-view";
import { formatDateTime } from "@/lib/format";
import {
  ExceptionStatusBadge,
  StatCard,
  StatusBadge,
  VerdictBadge,
} from "@/components/badges";
import { AlertTriangle, CheckCircle, MapPin, ShieldCheck, XCircle } from "@/components/icons";

export const metadata = { title: "Overview" };

export default function AdminOverviewPage() {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Operations overview
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Live status validation across the network — every scan checked
            before it is applied.
          </p>
        </div>
        <Link
          href="/confirm/BD70450000"
          className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50"
        >
          Open customer chatbot →
        </Link>
      </div>

      <Suspense fallback={<OverviewSkeleton />}>
        <OverviewContent />
      </Suspense>
    </div>
  );
}

async function OverviewContent() {
  await requireAdmin();

  const [
    totalShipments,
    delivered,
    openExceptions,
    blockedEvents,
    reviewEvents,
    totalEvents,
    acceptedEvents,
    recentEvents,
    openExceptionsList,
    shipmentsForMap,
    blockedEventMarkers,
  ] = await Promise.all([
    prisma.shipment.count(),
    prisma.shipment.count({ where: { status: "DELIVERED" } }),
    prisma.exception.count({ where: { status: { in: ["OPEN", "IN_REVIEW", "ESCALATED"] } } }),
    prisma.statusEvent.count({ where: { verdict: "BLOCKED" } }),
    prisma.statusEvent.count({ where: { verdict: "REVIEW" } }),
    prisma.statusEvent.count(),
    prisma.statusEvent.count({ where: { verdict: "ACCEPTED" } }),
    prisma.statusEvent.findMany({
      orderBy: { createdAt: "desc" },
      take: 8,
      include: {
        rider: { select: { name: true, employeeId: true } },
        shipment: { select: { trackingId: true, consigneeName: true } },
      },
    }),
    prisma.exception.findMany({
      where: { status: { in: ["OPEN", "IN_REVIEW", "ESCALATED"] } },
      orderBy: { severity: "desc" },
      take: 5,
      include: { shipment: { select: { trackingId: true } } },
    }),
    prisma.shipment.findMany({
      select: {
        id: true,
        trackingId: true,
        consigneeName: true,
        status: true,
        latitude: true,
        longitude: true,
      },
    }),
    prisma.statusEvent.findMany({
      where: { verdict: { in: ["BLOCKED", "REVIEW"] } },
      orderBy: { createdAt: "desc" },
      take: 30,
      select: {
        id: true,
        verdict: true,
        latitude: true,
        longitude: true,
        shipment: { select: { trackingId: true } },
      },
    }),
  ]);

  const accuracy =
    totalEvents > 0 ? Math.round((acceptedEvents / totalEvents) * 100) : 100;

  return (
    <div className="space-y-6">
      {/* KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Status accuracy"
          value={`${accuracy}%`}
          hint={`${acceptedEvents} of ${totalEvents} scans accepted cleanly`}
          accent="text-emerald-600"
          icon={<CheckCircle className="h-5 w-5 text-emerald-500" />}
        />
        <StatCard
          label="Blocked scans"
          value={blockedEvents}
          hint="False updates prevented pre-acceptance"
          accent="text-rose-600"
          icon={<XCircle className="h-5 w-5 text-rose-500" />}
        />
        <StatCard
          label="Held for review"
          value={reviewEvents}
          hint="Awaiting supervisor verification"
          accent="text-amber-600"
          icon={<AlertTriangle className="h-5 w-5 text-amber-500" />}
        />
        <StatCard
          label="Open exceptions"
          value={openExceptions}
          hint={`${delivered} of ${totalShipments} shipments delivered`}
          accent="text-indigo-600"
          icon={<ShieldCheck className="h-5 w-5 text-indigo-500" />}
        />
      </div>

      {/* Map + exceptions */}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="card overflow-hidden lg:col-span-2">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
            <div>
              <h2 className="font-semibold text-slate-900">Live network map</h2>
              <p className="text-xs text-slate-500">
                Pins = live shipments · rings = 100 m doorstep geofences ·
                dashed dots = blocked attempts
              </p>
            </div>
            <MapPin className="h-5 w-5 text-slate-400" />
          </div>
          <div className="p-4">
            <MapView
              shipments={shipmentsForMap}
              events={blockedEventMarkers.map((e) => ({
                id: e.id,
                trackingId: e.shipment.trackingId,
                verdict: e.verdict,
                latitude: e.latitude,
                longitude: e.longitude,
              }))}
            />
          </div>
        </div>

        <div className="card p-5">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold text-slate-900">Priority exceptions</h2>
            <Link
              href="/user/exceptions"
              className="text-sm font-medium text-indigo-600 hover:text-indigo-500"
            >
              View all →
            </Link>
          </div>
          <ul className="mt-4 space-y-3">
            {openExceptionsList.length === 0 && (
              <li className="rounded-lg border border-dashed border-slate-200 p-4 text-center text-sm text-slate-400">
                No open exceptions — all clear.
              </li>
            )}
            {openExceptionsList.map((ex) => (
              <li key={ex.id} className="rounded-lg border border-slate-200 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    {ex.type.replace(/_/g, " ")}
                  </span>
                  <ExceptionStatusBadge status={ex.status} />
                </div>
                <p className="mt-1.5 line-clamp-2 text-sm text-slate-700">
                  {ex.detail}
                </p>
                <div className="mt-2 flex items-center justify-between text-xs text-slate-400">
                  <span className="font-mono">{ex.shipment.trackingId}</span>
                  <span>severity {ex.severity}</span>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Recent activity */}
      <div className="card overflow-hidden">
        <div className="border-b border-slate-100 px-5 py-4">
          <h2 className="font-semibold text-slate-900">Recent status events</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/60 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                <th className="px-5 py-3">Tracking</th>
                <th className="px-5 py-3">Rider</th>
                <th className="px-5 py-3">Event</th>
                <th className="px-5 py-3">Distance</th>
                <th className="px-5 py-3">Score</th>
                <th className="px-5 py-3">Verdict</th>
                <th className="px-5 py-3">When</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {recentEvents.map((event) => (
                <tr key={event.id} className="hover:bg-slate-50/70">
                  <td className="px-5 py-3 font-mono text-xs font-medium text-slate-700">
                    {event.shipment.trackingId}
                  </td>
                  <td className="px-5 py-3 text-slate-600">
                    {event.rider.name}
                    <span className="ml-1.5 text-xs text-slate-400">
                      {event.rider.employeeId}
                    </span>
                  </td>
                  <td className="px-5 py-3">
                    <StatusBadge status={event.type} />
                  </td>
                  <td className="px-5 py-3 font-mono text-xs text-slate-500">
                    {event.distanceMeters} m
                  </td>
                  <td className="px-5 py-3 font-mono text-xs text-slate-500">
                    {event.anomalyScore}
                  </td>
                  <td className="px-5 py-3">
                    <VerdictBadge verdict={event.verdict} />
                  </td>
                  <td className="px-5 py-3 text-xs text-slate-400">
                    {formatDateTime(event.createdAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function OverviewSkeleton() {
  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="card h-28 animate-pulse bg-slate-100/70" />
        ))}
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="card h-[500px] animate-pulse bg-slate-100/70 lg:col-span-2" />
        <div className="card h-[500px] animate-pulse bg-slate-100/70" />
      </div>
    </div>
  );
}
