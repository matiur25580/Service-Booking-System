"use client";

import { MapContainer, Marker, Popup, TileLayer } from "react-leaflet";

export default function ProviderMap({ location }) {
  if (!location) return null;
  const position = [location.latitude, location.longitude];

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200">
      <MapContainer center={position} zoom={15} scrollWheelZoom className="h-[360px] w-full">
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <Marker position={position}>
          <Popup>Provider's latest shared location</Popup>
        </Marker>
      </MapContainer>
    </div>
  );
}
