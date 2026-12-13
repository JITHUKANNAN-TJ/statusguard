"use client";

import "leaflet/dist/leaflet.css";
import L from "leaflet";
import {
  Circle,
  MapContainer,
  Marker,
  Popup,
  ScaleControl,
  TileLayer,
} from "react-leaflet";
import type { MapEvent, MapShipment } from "./map-view";

const STATUS_COLORS: Record<string, string> = {
  DELIVERED: "#059669",
  OUT_FOR_DELIVERY: "#f59e0b",
  IN_TRANSIT: "#2c5480",
  UNDELIVERED: "#dc2626",
  RETURNED: "#64748b",
};

const VERDICT_COLORS: Record<string, string> = {
  ACCEPTED: "#059669",
  REVIEW: "#f59e0b",
  BLOCKED: "#dc2626",
};

/**
 * Google-style teardrop pin rendered as inline SVG.
 * The anchor (tip) sits exactly on the shipment coordinate.
 */
function pinIcon(color: string) {
  return L.divIcon({
    className: "",
    html: `<div class="sg-pin"><svg width="28" height="36" viewBox="0 0 28 36" aria-hidden="true"><path d="M14 35C14 35 26.4 21.6 26.4 13.7C26.4 7.1 20.9 1.6 14 1.6C7.1 1.6 1.6 7.1 1.6 13.7C1.6 21.6 14 35 14 35Z" fill="${color}" stroke="#ffffff" stroke-width="2" stroke-linejoin="round"/><circle cx="14" cy="13.7" r="5" fill="#ffffff"/></svg></div>`,
    iconSize: [28, 36],
    iconAnchor: [14, 35],
    popupAnchor: [0, -31],
  });
}

/** Round status dot for scan attempts; blocked attempts get a dashed ring. */
function attemptIcon(verdict: string) {
  const color = VERDICT_COLORS[verdict] ?? "#64748b";
  const blocked = verdict === "BLOCKED";
  return L.divIcon({
    className: "",
    html: `<div class="sg-dot${blocked ? " sg-dot--blocked" : ""}" style="--sg-dot:${color}">${
      blocked ? "<b>!</b>" : ""
    }</div>`,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
    popupAnchor: [0, -16],
  });
}

export default function LeafletMap({
  shipments,
  events,
}: {
  shipments: MapShipment[];
  events: MapEvent[];
}) {
  const center: [number, number] =
    shipments.length > 0
      ? [
          shipments.reduce((s, x) => s + x.latitude, 0) / shipments.length,
          shipments.reduce((s, x) => s + x.longitude, 0) / shipments.length,
        ]
      : [19.1334, 72.9133]; // IIT Bombay (Powai, Mumbai)

  return (
    <MapContainer
      center={center}
      zoom={12}
      scrollWheelZoom
      attributionControl={false}
      className="h-full w-full"
    >
      <ScaleControl position="bottomright" />

      <TileLayer
        attribution='© <a href="https://www.esri.com/">Esri</a>, HERE, Garmin, FAO, NOAA, USGS · © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}"
      />

      {/* Doorstep geofence radius for each shipment */}
      {shipments.map((s) => (
        <Circle
          key={`g-${s.id}`}
          center={[s.latitude, s.longitude]}
          radius={100}
          pathOptions={{
            color: STATUS_COLORS[s.status] ?? "#2c5480",
            weight: 1.5,
            fillOpacity: 0.08,
            opacity: 0.85,
          }}
        >
          <Popup>
            <strong>{s.trackingId}</strong>
            <br />
            {s.consigneeName}
            <br />
            Geofence: 100 m doorstep radius
          </Popup>
        </Circle>
      ))}

      {/* Shipment locations — Google-style pins */}
      {shipments.map((s) => (
        <Marker
          key={s.id}
          position={[s.latitude, s.longitude]}
          icon={pinIcon(STATUS_COLORS[s.status] ?? "#2c5480")}
        >
          <Popup>
            <strong>{s.trackingId}</strong>
            <br />
            {s.consigneeName}
            <br />
            Status: {s.status.replace(/_/g, " ")}
          </Popup>
        </Marker>
      ))}

      {/* Status attempts that were reviewed or blocked */}
      {events.map((e) => (
        <Marker
          key={`e-${e.id}`}
          position={[e.latitude, e.longitude]}
          icon={attemptIcon(e.verdict)}
        >
          <Popup>
            <strong>{e.trackingId}</strong>
            <br />
            {e.verdict === "BLOCKED"
              ? "Blocked scan attempt"
              : "Held for review"}
          </Popup>
        </Marker>
      ))}
    </MapContainer>
  );
}
