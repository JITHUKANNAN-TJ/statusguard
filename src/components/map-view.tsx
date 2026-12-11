"use client";

import dynamic from "next/dynamic";
import { Component, Fragment, type ReactNode } from "react";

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

/**
 * Leaflet can throw while Fast Refresh re-creates the map instance during
 * development ("_leaflet_pos", "container is being reused by another
 * instance"). This boundary catches the error and remounts the map on a
 * brand-new container div (the `key` bump), which always initialises cleanly.
 * After repeated failures it settles on a quiet fallback instead of looping.
 */
class MapBoundary extends Component<
  { children: ReactNode },
  { attempt: number; failed: boolean }
> {
  state = { attempt: 0, failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch() {
    // Remount on a fresh container up to 3 times, then stay on the fallback.
    this.setState((s) =>
      s.attempt < 2
        ? { attempt: s.attempt + 1, failed: false }
        : { attempt: s.attempt, failed: true }
    );
  }

  render() {
    if (this.state.failed) {
      return (
        <div className="flex h-full items-center justify-center rounded-xl bg-slate-100 text-sm text-slate-400">
          Map unavailable — reload the page to retry.
        </div>
      );
    }
    return <Fragment key={this.state.attempt}>{this.props.children}</Fragment>;
  }
}

export default function MapView(props: {
  shipments: MapShipment[];
  events: MapEvent[];
}) {
  return (
    <div className="h-[440px] w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
      <MapBoundary>
        <LeafletMap {...props} />
      </MapBoundary>
    </div>
  );
}
