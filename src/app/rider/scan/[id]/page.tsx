"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import RiderScanForm from "@/components/rider-scan-form";
import { useRiderSession } from "@/components/rider-session";

/** The doorstep scan flow for a single assigned shipment. */
export default function ScanPage() {
  const { id } = useParams<{ id: string }>();
  const { state, fingerprint, refresh } = useRiderSession();

  if (state.phase === "loading") {
    return <div className="card h-96 animate-pulse bg-slate-100/70" />;
  }

  // The shell redirects signed-out riders back to `/rider`.
  if (state.phase === "anonymous") return null;

  const shipment = state.shipments.find((s) => s.id === id);

  if (!shipment) {
    return (
      <div className="card p-10 text-center">
        <p className="font-medium text-slate-700">Shipment not found</p>
        <p className="mt-1 text-sm text-slate-500">
          This shipment is not assigned to your route.
        </p>
        <Link
          href="/rider"
          className="mt-5 inline-flex rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-emerald-500"
        >
          Back to shipments
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <Link
        href="/rider"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 transition hover:text-slate-800"
      >
        ← Back to shipments
      </Link>

      <RiderScanForm
        shipment={shipment}
        fingerprint={fingerprint}
        onSubmitted={refresh}
      />

      <p className="text-center text-xs text-slate-400">
        Every scan runs the doorstep checks before it is saved.
      </p>
    </div>
  );
}
