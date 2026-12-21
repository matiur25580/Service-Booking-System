"use client";

import { useEffect, useRef, useState } from "react";
import { apiRequest } from "../../lib/api";
import { useAuth } from "../auth/AuthProvider";

export default function ProviderLocationShare({ bookingId }) {
  const { accessToken } = useAuth();
  const [sharing, setSharing] = useState(false);
  const [message, setMessage] = useState("");
  const watchId = useRef(null);
  const lastSentAt = useRef(0);

  const stopSharing = async () => {
    if (watchId.current !== null && typeof navigator !== "undefined" && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchId.current);
    }
    watchId.current = null;
    setSharing(false);
    try {
      await apiRequest(`/bookings/${bookingId}/location`, {
        method: "DELETE",
        token: accessToken
      });
      setMessage("Location sharing stopped and the last shared position was cleared.");
    } catch (error) {
      setMessage(error.message);
    }
  };

  useEffect(() => () => {
    if (watchId.current !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchId.current);
      void apiRequest(`/bookings/${bookingId}/location`, {
        method: "DELETE",
        token: accessToken
      }).catch(() => {});
    }
  }, [bookingId, accessToken]);

  const startSharing = () => {
    if (!navigator.geolocation) {
      setMessage("Geolocation is not supported by this browser.");
      return;
    }
    setMessage("Requesting location permission…");
    watchId.current = navigator.geolocation.watchPosition(async (position) => {
      const now = Date.now();
      if (now - lastSentAt.current < 8000) return;
      lastSentAt.current = now;
      try {
        await apiRequest(`/bookings/${bookingId}/location`, {
          method: "PUT",
          token: accessToken,
          body: JSON.stringify({
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
            accuracy: position.coords.accuracy
          })
        });
        setMessage("Your location is being shared with this customer.");
        setSharing(true);
      } catch (error) {
        setMessage(error.message);
        void stopSharing();
      }
    }, (error) => {
      setMessage(error.code === 1 ? "Location permission was denied." : "Unable to read your location. Please try again.");
      stopSharing();
    }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 });
    setSharing(true);
  };

  return (
    <div className="mt-4 rounded-xl border border-indigo-100 bg-indigo-50 p-4">
      <p className="text-sm font-semibold text-slate-900">Live location sharing</p>
      <p className="mt-1 text-xs leading-5 text-slate-600">Your GPS location is shared only with the customer for this active booking. You can stop sharing at any time.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {!sharing ? (
          <button onClick={startSharing} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white">Start sharing location</button>
        ) : (
          <button onClick={stopSharing} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700">Stop sharing</button>
        )}
      </div>
      {message && <p role="status" className="mt-2 text-xs text-slate-600">{message}</p>}
    </div>
  );
}
