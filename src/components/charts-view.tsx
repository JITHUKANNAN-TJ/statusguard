"use client";

import dynamic from "next/dynamic";

/**
 * Recharts needs a browser-measured container, so the panel is loaded
 * client-side only (same pattern as the Leaflet map).
 */
const ChartsPanel = dynamic(() => import("./charts"), {
  ssr: false,
  loading: () => (
    <div className="grid gap-6 lg:grid-cols-3">
      <div className="card h-80 animate-pulse bg-slate-100/70 lg:col-span-2" />
      <div className="card h-80 animate-pulse bg-slate-100/70" />
    </div>
  ),
});

export default ChartsPanel;
