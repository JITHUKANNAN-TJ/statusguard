"use client";

import Link from "next/link";
import { ArrowRight } from "@/components/icons";
import RiderLogin from "@/components/rider-login";
import { useRiderSession } from "@/components/rider-session";

const STATUS_TONE: Record<string, string> = {
  DELIVERED: "bg-emerald-100 text-emerald-700",
  OUT_FOR_DELIVERY: "bg-amber-100 text-amber-700",
  IN_TRANSIT: "bg-indigo-100 text-indigo-700",
  UNDELIVERED: "bg-rose-100 text-rose-700",
  RETURNED: "bg-slate-100 text-slate-600",
};

/** Rider portal home: sign-in, or the day's route with one-tap scan entry. */
export default function RiderHomePage() {
  const { state } = useRiderSession();

  if (state.phase === "loading") {
    return (
      <div className="space-y-4">
        <div className="card h-32 animate-pulse bg-slate-100/70" />
        <div className="card h-64 animate-pulse bg-slate-100/70" />
      </div>
    );
  }

  if (state.phase === "anonymous") return <RiderLogin />;

  const { rider, shipments } = state;
  const delivered = shipments.filter((s) => s.status === "DELIVERED").length;
  const reliabilityTone =
    rider.reliabilityScore >= 90
      ? "text-emerald-600"
      : rider.reliabilityScore >= 75
        ? "text-amber-600"
        : "text-rose-600";

  return (
    <div className="space-y-6">
      {/* Rider card */}
      <div className="card overflow-hidden">
        <div className="bg-emerald-600 px-5 py-4 text-white">
          <p className="text-xs font-semibold uppercase tracking-wider text-emerald-100">
            Rider portal
          </p>
          <h1 className="mt-1 text-xl font-bold tracking-tight">
            {rider.name}
          </h1>
          <p className="mt-0.5 text-sm text-emerald-100">
            {rider.employeeId}
            {rider.phone ? ` · ${rider.phone}` : ""}
          </p>
        </div>
        <dl className="grid grid-cols-3 divide-x divide-slate-100 px-2 py-4 text-center">
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-400">
              Assigned
            </dt>
            <dd className="mt-1 text-2xl font-bold text-slate-900">
              {shipments.length}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-400">
              Delivered
            </dt>
            <dd className="mt-1 text-2xl font-bold text-slate-900">
              {delivered}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-400">
              Reliability
            </dt>
            <dd className={`mt-1 text-2xl font-bold ${reliabilityTone}`}>
              {rider.reliabilityScore}%
            </dd>
          </div>
        </dl>
      </div>

      {/* Shipments */}
      <section>
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-slate-500">
          Your shipments ({shipments.length})
        </h2>

        {shipments.length === 0 ? (
          <div className="card p-10 text-center">
            <p className="font-medium text-slate-700">No shipments assigned</p>
            <p className="mt-1 text-sm text-slate-500">
              Ask your dispatcher to assign shipments to your route.
            </p>
          </div>
        ) : (
          <ul className="space-y-3">
            {shipments.map((s) => (
              <li key={s.id}>
                <Link
                  href={`/rider/scan/${s.id}`}
                  className="card flex items-center gap-4 p-4 transition hover:border-emerald-300 hover:shadow-md"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-slate-700">
                        {s.trackingId}
                      </span>
                      <span
                        className={`rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${
                          STATUS_TONE[s.status] ?? "bg-slate-100 text-slate-600"
                        }`}
                      >
                        {s.status.replace(/_/g, " ")}
                      </span>
                    </div>
                    <p className="mt-1 truncate text-sm font-medium text-slate-900">
                      {s.consigneeName}
                    </p>
                    <p className="truncate text-xs text-slate-500">
                      {s.address}
                    </p>
                  </div>
                  <span className="flex shrink-0 items-center gap-1 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white shadow-sm">
                    Scan
                    <ArrowRight className="h-3.5 w-3.5" />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
