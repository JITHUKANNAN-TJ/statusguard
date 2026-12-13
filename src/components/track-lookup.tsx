"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowRight, MapPin } from "@/components/icons";

export default function TrackLookup({ defaultValue = "" }: { defaultValue?: string }) {
  const router = useRouter();
  const [value, setValue] = useState(defaultValue);
  const [error, setError] = useState<string | null>(null);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const orderNumber = value.trim().toUpperCase();
    if (!orderNumber) {
      setError("Enter your order number.");
      return;
    }
    setError(null);
    router.push(`/track/${encodeURIComponent(orderNumber)}`);
  }

  return (
    <form onSubmit={submit} className="card mx-auto mt-8 max-w-xl p-5 sm:p-6">
      <label htmlFor="order-number" className="text-sm font-medium text-slate-700">
        Order number
      </label>
      <div className="mt-2 flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <MapPin className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            id="order-number"
            value={value}
            onChange={(e) => setValue(e.target.value.toUpperCase())}
            placeholder="ORD-1042"
            autoComplete="off"
            className="w-full rounded-lg border border-slate-300 py-2.5 pl-9 pr-3 font-mono text-sm uppercase tracking-wide focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
          />
        </div>
        <button
          type="submit"
          className="flex items-center justify-center gap-2 rounded-lg bg-brand-700 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-brand-800"
        >
          Track order
          <ArrowRight className="h-4 w-4" />
        </button>
      </div>
      {error && <p className="mt-2 text-xs text-red-600">{error}</p>}
    </form>
  );
}
