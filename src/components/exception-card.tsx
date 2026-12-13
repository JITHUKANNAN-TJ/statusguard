/* eslint-disable @next/next/no-img-element */
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ExceptionStatusBadge, SeverityMeter } from "@/components/badges";
import { formatDateTime } from "@/lib/format";

export interface ExceptionDto {
  id: string;
  type: string;
  status: string;
  severity: number;
  detail: string;
  createdAt: string;
  shipmentId: string;
  trackingId: string;
  consigneeName: string;
  resolution: string | null;
  eventVerdict: string | null;
  eventDistance: number | null;
  eventPhotoUrl: string | null;
}

export default function ExceptionCard({ exception }: { exception: ExceptionDto }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [expanded, setExpanded] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function act(action: "RESOLVE" | "ESCALATE" | "REOPEN") {
    setBusy(action);
    setError(null);
    try {
      const res = await fetch(`/api/exceptions/${exception.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, resolution: note || undefined }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error ?? "Action failed.");
        return;
      }
      router.refresh();
    } catch {
      setError("Network error.");
    } finally {
      setBusy(null);
    }
  }

  const isOpen = exception.status !== "RESOLVED";

  return (
    <li className="card p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold uppercase tracking-wide text-slate-700">
              {exception.type.replace(/_/g, " ")}
            </span>
            <ExceptionStatusBadge status={exception.status} />
          </div>
          <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-slate-600">
            {exception.detail}
          </p>
        </div>
        <div className="text-right">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-400">
            Severity
          </p>
          <div className="mt-1">
            <SeverityMeter value={exception.severity} />
          </div>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-slate-500">
        <span className="font-mono font-medium text-slate-700">
          {exception.trackingId}
        </span>
        <span>Consignee: {exception.consigneeName}</span>
        {exception.eventVerdict && (
          <span>
            Scan verdict: <strong>{exception.eventVerdict}</strong>
            {exception.eventDistance != null && ` · ${exception.eventDistance} m away`}
          </span>
        )}
        <span>{formatDateTime(exception.createdAt)}</span>
      </div>

      {exception.eventPhotoUrl && (
        <p className="mt-3">
          <a
            href={exception.eventPhotoUrl}
            target="_blank"
            rel="noreferrer"
            className="block"
          >
            <img
              src={exception.eventPhotoUrl}
              alt={`Proof of delivery for ${exception.trackingId}`}
              className="h-36 w-56 rounded-lg border border-slate-200 object-cover"
            />
          </a>
        </p>
      )}

      {exception.resolution && (
        <p className="mt-3 rounded-lg bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-800">
          <strong className="font-semibold">Resolution:</strong>{" "}
          {exception.resolution}
        </p>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        {isOpen ? (
          <>
            <button
              type="button"
              onClick={() => act("RESOLVE")}
              disabled={!!busy}
              className="rounded-lg bg-brand-700 px-3.5 py-2 text-sm font-semibold text-white shadow-sm hover:bg-brand-800 disabled:opacity-60"
            >
              {busy === "RESOLVE" ? "Resolving…" : "Resolve"}
            </button>
            <button
              type="button"
              onClick={() => act("ESCALATE")}
              disabled={!!busy}
              className="rounded-lg border border-red-200 bg-white px-3.5 py-2 text-sm font-semibold text-red-700 shadow-sm hover:bg-red-50 disabled:opacity-60"
            >
              {busy === "ESCALATE" ? "Escalating…" : "Escalate"}
            </button>
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              {expanded ? "Cancel" : "Add note"}
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={() => act("REOPEN")}
            disabled={!!busy}
            className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            {busy === "REOPEN" ? "Reopening…" : "Reopen"}
          </button>
        )}
      </div>

      {expanded && (
        <div className="mt-3 flex gap-2">
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Resolution note (optional)"
            className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
          />
          <button
            type="button"
            onClick={() => act("RESOLVE")}
            disabled={!!busy}
            className="rounded-lg bg-brand-700 px-3.5 py-2 text-sm font-semibold text-white hover:bg-brand-800 disabled:opacity-60"
          >
            Save
          </button>
        </div>
      )}

      {error && (
        <p className="mt-3 text-sm text-red-600" role="alert">
          {error}
        </p>
      )}
    </li>
  );
}
