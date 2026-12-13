"use client";

import { useState } from "react";
import { Camera, CheckCircle, MapPin, XCircle } from "@/components/icons";
import PhotoCapture from "@/components/photo-capture";
import type {
  GpsState,
  RiderShipment,
  ScanResult,
} from "@/lib/rider-types";

/**
 * The doorstep scan flow: GPS capture (real or simulated), photo proof,
 * consignee OTP and notes, submitted to `/api/status` for validation.
 */
export default function SubmitForm({
  shipment,
  fingerprint,
  onSubmitted,
}: {
  shipment: RiderShipment;
  fingerprint: string | null;
  onSubmitted: () => void;
}) {
  const [gps, setGps] = useState<GpsState>({ phase: "idle" });
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [otp, setOtp] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ScanResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  function locate() {
    if (!("geolocation" in navigator)) {
      setError("Geolocation unavailable — use a simulation preset below.");
      return;
    }
    setGps({ phase: "locating" });
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        setGps({
          phase: "ready",
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          label: "Device GPS",
        }),
      () => {
        setGps({ phase: "idle" });
        setError(
          "Location permission denied — use a simulation preset below."
        );
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  }

  function simulate(kind: "doorstep" | "nearby" | "far") {
    const offsets: Record<string, [number, number]> = {
      doorstep: [0.0001, 0.0001], // ~15 m
      nearby: [0.002, 0.0015], // ~250 m → review band
      far: [0.021, -0.018], // ~2.4 km → blocked
    };
    const [dLat, dLng] = offsets[kind];
    setGps({
      phase: "ready",
      lat: shipment.latitude + dLat,
      lng: shipment.longitude + dLng,
      label:
        kind === "doorstep"
          ? "Simulated: at doorstep"
          : kind === "nearby"
            ? "Simulated: nearby street"
            : "Simulated: far from address",
    });
    setError(null);
  }

  async function submit(type: "DELIVERED" | "UNDELIVERED" | "OUT_FOR_DELIVERY") {
    if (gps.phase !== "ready") {
      setError("Capture your location first.");
      return;
    }
    if (photoBusy) {
      setError("Wait for the photo to finish uploading.");
      return;
    }
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const res = await fetch("/api/status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          shipmentId: shipment.id,
          type,
          latitude: Number(gps.lat.toFixed(6)),
          longitude: Number(gps.lng.toFixed(6)),
          timestamp: new Date().toISOString(),
          deviceFingerprint: fingerprint ?? undefined,
          hasPhoto: Boolean(photoUrl),
          photoUrl: photoUrl ?? undefined,
          otp: otp || undefined,
          notes: notes || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Submission failed.");
        return;
      }
      setResult(data as ScanResult);
      onSubmitted();
    } catch {
      setError("Network error.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card p-5">
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-slate-900">
            Record status · {shipment.consigneeName}
          </p>
          <p className="font-mono text-xs text-slate-500">
            {shipment.trackingId}
          </p>
        </div>
        <span className="rounded-md bg-slate-100 px-2 py-1 text-xs font-semibold text-slate-600">
          {shipment.status.replace(/_/g, " ")}
        </span>
      </div>

      {/* GPS */}
      <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm font-medium text-slate-700">
            <MapPin
              className={`h-4.5 w-4.5 ${gps.phase === "ready" ? "text-emerald-600" : "text-slate-400"}`}
            />
            {gps.phase === "locating" && "Locating device…"}
            {gps.phase === "idle" && "Location not captured"}
            {gps.phase === "ready" && (
              <span className="font-mono text-xs text-slate-600">
                {gps.lat.toFixed(5)}, {gps.lng.toFixed(5)} · {gps.label}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={locate}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50"
          >
            Use device GPS
          </button>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => simulate("doorstep")}
            className="rounded-lg bg-emerald-100 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-200"
          >
            Simulate: at doorstep
          </button>
          <button
            type="button"
            onClick={() => simulate("nearby")}
            className="rounded-lg bg-amber-100 px-2.5 py-1.5 text-xs font-semibold text-amber-700 hover:bg-amber-200"
          >
            Simulate: 250 m away
          </button>
          <button
            type="button"
            onClick={() => simulate("far")}
            className="rounded-lg bg-red-100 px-2.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-200"
          >
            Simulate: 2.4 km away
          </button>
        </div>
      </div>

      {/* POD + OTP */}
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <div>
          <PhotoCapture
            value={photoUrl}
            onChange={setPhotoUrl}
            onBusyChange={setPhotoBusy}
            disabled={busy}
          />
        </div>
        <div>
          <label
            htmlFor="otp"
            className="block text-sm font-medium text-slate-700"
          >
            Consignee OTP
          </label>
          <input
            id="otp"
            inputMode="numeric"
            pattern="\d{6}"
            value={otp}
            onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
            placeholder="6-digit code"
            className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 font-mono text-sm tracking-widest focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
          />
          <p className="mt-1.5 text-xs text-slate-400">
            {shipment.orderNumber ? (
              <>
                Sent to the consignee for{" "}
                <span className="font-mono text-slate-600">
                  {shipment.orderNumber}
                </span>{" "}
                by SMS or WhatsApp. Ask them to read it out.
              </>
            ) : (
              <>
                Code shown to the consignee
                <span className="mx-1 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-slate-600">
                  {shipment.otp}
                </span>
                <span className="font-medium text-amber-600">· demo</span>
              </>
            )}
          </p>
        </div>
      </div>

      <div className="mt-4">
        <label htmlFor="notes" className="block text-sm font-medium text-slate-700">
          Notes (optional)
        </label>
        <input
          id="notes"
          value={notes}
          onChange={(e) => setNotes(e.target.value.slice(0, 500))}
          placeholder="e.g. handed to security desk"
          className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
        />
      </div>

      {error && (
        <p role="alert" className="mt-4 rounded-lg bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
          {error}
        </p>
      )}

      {/* Actions */}
      <div className="mt-5 grid gap-2.5 sm:grid-cols-3">
        <button
          type="button"
          onClick={() => submit("DELIVERED")}
          disabled={busy || photoBusy}
          className="rounded-lg bg-brand-700 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-brand-800 disabled:opacity-60"
        >
          {busy ? "Validating…" : "Mark delivered"}
        </button>
        <button
          type="button"
          onClick={() => submit("UNDELIVERED")}
          disabled={busy || photoBusy}
          className="rounded-lg bg-amber-500 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-amber-400 disabled:opacity-60"
        >
          Undelivered attempt
        </button>
        <button
          type="button"
          onClick={() => submit("OUT_FOR_DELIVERY")}
          disabled={busy || photoBusy}
          className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm hover:bg-slate-50 disabled:opacity-60"
        >
          Out for delivery
        </button>
      </div>

      {/* Result */}
      {result && <ResultPanel result={result} />}
    </div>
  );
}

function ResultPanel({ result }: { result: ScanResult }) {
  const tone =
    result.verdict === "ACCEPTED"
      ? {
          border: "border-emerald-200",
          bg: "bg-emerald-50",
          text: "text-emerald-800",
          title: "Status accepted",
          icon: <CheckCircle className="h-6 w-6 text-emerald-600" />,
        }
      : result.verdict === "REVIEW"
        ? {
            border: "border-amber-200",
            bg: "bg-amber-50",
            text: "text-amber-800",
            title: "Held for verification",
            icon: <Camera className="h-6 w-6 text-amber-600" />,
          }
        : {
            border: "border-red-200",
            bg: "bg-red-50",
            text: "text-red-800",
            title: "Update blocked",
            icon: <XCircle className="h-6 w-6 text-red-600" />,
          };

  return (
    <div className={`mt-5 overflow-hidden rounded-xl border ${tone.border} ${tone.bg}`}>
      <div className={`flex items-center gap-3 px-4 py-3 ${tone.text}`}>
        {tone.icon}
        <div>
          <p className="font-semibold">{tone.title}</p>
          <p className="text-xs opacity-80">
            {result.applied
              ? "Applied to the shipment and visible to the customer."
              : "Not applied — an exception has been raised for review."}
          </p>
        </div>
        <div className="ml-auto text-right">
          <p className="text-xs uppercase tracking-wide opacity-70">Anomaly</p>
          <p className="font-mono text-lg font-bold">{result.anomalyScore}</p>
        </div>
      </div>

      <ul className="divide-y divide-white/70 bg-white/60">
        {result.checks.map((check) => (
          <li key={check.id} className="flex items-start gap-3 px-4 py-2.5">
            {check.passed ? (
              <CheckCircle className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
            ) : (
              <XCircle
                className={`mt-0.5 h-4 w-4 shrink-0 ${check.severity === "block" ? "text-red-500" : "text-amber-500"}`}
              />
            )}
            <div className="min-w-0">
              <p className="text-sm font-medium text-slate-800">
                {check.label}
                {check.value && (
                  <span className="ml-2 font-mono text-xs font-normal text-slate-400">
                    {check.value}
                  </span>
                )}
              </p>
              <p className="text-xs leading-relaxed text-slate-500">
                {check.detail}
              </p>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
