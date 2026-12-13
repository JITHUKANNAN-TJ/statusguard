"use client";

import { useState } from "react";
import { CheckCircle, Lock, ShieldCheck } from "@/components/icons";

export default function OtpCard({
  orderNumber,
  code,
  status,
  verified,
  channel,
  sentAt,
  deliveryFailed,
}: {
  orderNumber: string;
  code: string;
  status: string;
  verified: boolean;
  channel: string | null;
  sentAt: string | null;
  deliveryFailed: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; detail: string } | null>(null);

  const eligible = status === "OUT_FOR_DELIVERY";

  async function resend() {
    setBusy(true);
    setResult(null);
    try {
      const res = await fetch(`/api/track/${orderNumber}/otp`, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      setResult({
        ok: Boolean(res.ok && data.ok),
        detail:
          data.detail ??
          data.error ??
          (res.ok ? "Delivery code sent." : "Could not resend the code."),
      });
    } catch {
      setResult({ ok: false, detail: "Network error — try again." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card p-5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-semibold text-slate-900">
          <ShieldCheck className="h-4.5 w-4.5 text-brand-600" />
          Delivery code
        </h2>
        {verified && (
          <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-200">
            <CheckCircle className="h-3 w-3" /> Verified
          </span>
        )}
      </div>

      {verified ? (
        <p className="mt-4 rounded-lg bg-emerald-50 px-3.5 py-3 text-sm text-emerald-800">
          The code was verified at the doorstep and the delivery is complete.
        </p>
      ) : eligible ? (
        <>
          <p className="mt-3 text-sm text-slate-500">
            Share this code with the associate only when the parcel is in your
            hands.
          </p>
          <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-4 text-center">
            <p className="font-mono text-3xl font-bold tracking-[0.35em] text-slate-900">
              {code}
            </p>
          </div>

          <p className="mt-3 text-xs text-slate-400">
            {channel === "SMS"
              ? "Also sent by SMS"
              : channel === "WHATSAPP"
                ? "Also sent on WhatsApp"
                : "Carrier message pending"}{" "}
            {sentAt ? `· ${sentAt}` : ""}
          </p>

          {deliveryFailed && (
            <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-800">
              The carrier message could not be delivered, so your code is shown
              here for this live delivery. You can also resend it below.
            </p>
          )}

          <button
            type="button"
            onClick={resend}
            disabled={busy}
            className="mt-3 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 shadow-sm hover:bg-slate-50 disabled:opacity-60"
          >
            {busy ? "Sending…" : "Resend code by SMS or WhatsApp"}
          </button>

          {result && (
            <p
              role="status"
              className={`mt-2 rounded-lg px-3 py-2 text-xs leading-relaxed ${
                result.ok
                  ? "bg-emerald-50 text-emerald-800"
                  : "bg-amber-50 text-amber-800"
              }`}
            >
              {result.detail}
            </p>
          )}
        </>
      ) : (
        <p className="mt-4 flex items-start gap-2 rounded-lg bg-slate-50 px-3.5 py-3 text-sm text-slate-500">
          <Lock className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
          Your delivery code appears here, and is sent to your phone, when the
          parcel leaves the last-mile hub.
        </p>
      )}
    </section>
  );
}
