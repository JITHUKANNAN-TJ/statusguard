"use client";

import dynamic from "next/dynamic";

const LeafletMap = dynamic(() => import("./leaflet-map"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full items-center justify-center rounded-xl bg-slate-100 text-sm text-slate-400">
      Loading map…
    </div>
  ),
});

export interface MapShipment {
  id: string;
  trackingId: string;
  consigneeName: string;
  status: string;
  latitude: number;
  longitude: number;
}

export interface MapEvent {
  id: string;
  trackingId: string;
  verdict: "ACCEPTED" | "REVIEW" | "BLOCKED";
  latitude: number;
  longitude: number;
}

export default function MapView(props: {
  shipments: MapShipment[];
  events: MapEvent[];
}) {
  return (
    <div className="h-[440px] w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
      <LeafletMap {...props} />
    </div>
  );
}
