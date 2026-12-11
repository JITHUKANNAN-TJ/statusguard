"use client";

import { Fingerprint } from "@/components/icons";
import { useRiderSession } from "@/components/rider-session";

/** Rider profile: identity, reliability score and enrolled device. */
export default function ProfilePage() {
  const { state, fingerprint, signOut } = useRiderSession();

  if (state.phase === "loading") {
    return (
      <div className="space-y-4">
        <div className="card h-40 animate-pulse bg-slate-100/70" />
        <div className="card h-48 animate-pulse bg-slate-100/70" />
      </div>
    );
  }

  // The shell redirects signed-out riders back to `/rider`.
  if (state.phase === "anonymous") return null;

  const rider = state.rider;
  const initials = rider.name
    .split(" ")
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
  const reliabilityTone =
    rider.reliabilityScore >= 90
      ? "text-emerald-600"
      : rider.reliabilityScore >= 75
        ? "text-amber-600"
        : "text-rose-600";
  const device = fingerprint ?? rider.deviceFingerprint ?? "Not enrolled";

  return (
    <div className="space-y-5">
      <div className="card p-6 text-center">
        <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-600 text-xl font-bold text-white">
          {initials}
        </span>
        <h1 className="mt-3 text-xl font-bold tracking-tight text-slate-900">
          {rider.name}
        </h1>
        <p className="mt-0.5 text-sm text-slate-500">
          {rider.employeeId}
          {rider.phone ? ` · ${rider.phone}` : ""}
        </p>
        <p className="mt-3 text-sm text-slate-500">
          Reliability score{" "}
          <span className={`text-lg font-bold ${reliabilityTone}`}>
            {rider.reliabilityScore}%
          </span>
        </p>
      </div>

      <div className="card divide-y divide-slate-100 px-5">
        <Row label="Role" value="Delivery associate" />
        <Row label="Employee ID" value={rider.employeeId} mono />
        {rider.phone && <Row label="Phone" value={rider.phone} mono />}
        <Row
          label="Reliability"
          value={`${rider.reliabilityScore}%`}
          mono
          valueClass={reliabilityTone}
        />
        <div className="flex items-start gap-4 py-3.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
            <Fingerprint className="h-4.5 w-4.5" />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-medium text-slate-700">
              Enrolled device
            </p>
            <p className="mt-0.5 break-all font-mono text-xs text-slate-500">
              {device}
            </p>
          </div>
        </div>
      </div>

      <button
        type="button"
        onClick={() => signOut()}
        className="w-full rounded-lg border border-rose-200 bg-white px-4 py-3 text-sm font-semibold text-rose-600 shadow-sm transition hover:bg-rose-50"
      >
        Sign out of rider portal
      </button>
    </div>
  );
}

function Row({
  label,
  value,
  mono,
  valueClass,
}: {
  label: string;
  value: string;
  mono?: boolean;
  valueClass?: string;
}) {
  return (
    <div className="flex items-center justify-between gap-4 py-3.5">
      <p className="text-sm font-medium text-slate-700">{label}</p>
      <p
        className={`text-sm text-slate-600 ${mono ? "font-mono" : ""} ${valueClass ?? ""}`}
      >
        {value}
      </p>
    </div>
  );
}
