/* eslint-disable @next/next/no-img-element */
"use client";

import { useEffect, useState } from "react";
import { Clock } from "@/components/icons";
import { formatDateTime } from "@/lib/format";
import type { RiderHistoryEvent } from "@/lib/rider-types";

const VERDICT_TONE: Record<string, { chip: string; label: string }> = {
  ACCEPTED: { chip: "bg-emerald-100 text-emerald-700", label: "Accepted" },
  REVIEW: { chip: "bg-amber-100 text-amber-700", label: "Held" },
  BLOCKED: { chip: "bg-red-100 text-red-700", label: "Blocked" },
};

/** The rider's own scan history — every verdict, in order. */
export default function HistoryPage() {
  const [events, setEvents] = useState<RiderHistoryEvent[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    fetch("/api/rider/events")
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error())))
      .then((data: { events: RiderHistoryEvent[] }) => setEvents(data.events))
      .catch(() => setFailed(true));
  }, []);

  if (failed) {
    return (
      <div className="card p-8 text-center text-sm text-slate-500">
        Could not load your scan history. Pull to refresh and try again.
      </div>
    );
  }

  if (events === null) {
    return (
      <div className="space-y-3">
        <div className="card h-20 animate-pulse bg-slate-100/70" />
        <div className="card h-20 animate-pulse bg-slate-100/70" />
        <div className="card h-20 animate-pulse bg-slate-100/70" />
      </div>
    );
  }

  if (events.length === 0) {
    return (
      <div className="card p-10 text-center">
        <Clock className="mx-auto h-8 w-8 text-slate-300" />
        <p className="mt-3 font-medium text-slate-700">No scans yet</p>
        <p className="mt-1 text-sm text-slate-500">
          Your status updates and their verdicts will appear here.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-slate-900">
          Scan history
        </h1>
        <p className="mt-0.5 text-sm text-slate-500">
          {events.length} most recent status update{events.length === 1 ? "" : "s"}
        </p>
      </div>

      <ul className="space-y-3">
        {events.map((e) => {
          const tone = VERDICT_TONE[e.verdict] ?? VERDICT_TONE.ACCEPTED!;
          return (
            <li key={e.id} className="card p-4">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`rounded-md px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide ${tone.chip}`}
                >
                  {tone.label}
                </span>
                <span className="text-sm font-semibold text-slate-800">
                  {e.type.replace(/_/g, " ")}
                </span>
                <span className="font-mono text-xs text-slate-500">
                  {e.shipment.trackingId}
                </span>
                <span className="ml-auto text-xs text-slate-400">
                  {formatDateTime(e.timestamp)}
                </span>
              </div>

              <p className="mt-1.5 text-sm text-slate-600">
                {e.shipment.consigneeName}
              </p>

              <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
                <span>
                  Distance{" "}
                  <span className="font-mono font-semibold text-slate-700">
                    {Math.round(e.distanceMeters)} m
                  </span>
                </span>
                <span>
                  Anomaly{" "}
                  <span className="font-mono font-semibold text-slate-700">
                    {e.anomalyScore}
                  </span>
                </span>
                {e.reason && (
                  <span className="min-w-0 flex-1 truncate">
                    {e.reason}
                  </span>
                )}
              </div>

              {e.notes && (
                <p className="mt-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500">
                  Note: {e.notes}
                </p>
              )}
              {e.photoUrl && (
                <p className="mt-2">
                  <a
                    href={e.photoUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="block rounded-lg border border-slate-200 bg-slate-50"
                  >
                    <img
                      src={e.photoUrl}
                      alt={`Proof of delivery for ${e.shipment.trackingId}`}
                      className="h-28 w-full rounded-lg object-cover"
                    />
                  </a>
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
