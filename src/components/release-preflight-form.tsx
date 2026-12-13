"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ShieldCheck } from "@/components/icons";

/** Operations release for a HIGH-risk pre-flight hold. */
export default function ReleasePreflightForm({ orderId }: { orderId: string }) {
  const router = useRouter();
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/orders/${orderId}/release`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ note }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Could not release the order.");
        return;
      }
      setNote("");
      router.refresh();
    } catch {
      setError("Network error.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="mt-3">
      <label htmlFor="release-note" className="text-xs font-medium text-amber-900">
        How was the risk resolved?
      </label>
      <textarea
        id="release-note"
        value={note}
        onChange={(e) => setNote(e.target.value.slice(0, 500))}
        rows={3}
        placeholder="e.g. Called the customer, corrected the PIN to 560038 and added a landmark."
        className="mt-1.5 w-full rounded-lg border border-amber-200 bg-white px-3 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
      />
      {error && (
        <p role="alert" className="mt-2 text-xs text-red-700">
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={busy || note.trim().length < 8}
        className="mt-2 flex items-center gap-2 rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-brand-800 disabled:opacity-50"
      >
        <ShieldCheck className="h-4 w-4" />
        {busy ? "Releasing…" : "Release to supplier"}
      </button>
      <p className="mt-1.5 text-[11px] text-amber-800">
        The note is written to the audit trail and shown on the customer
        tracking page.
      </p>
    </form>
  );
}
