"use client";

import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { io } from "socket.io-client";
import { getRealtimeAccessToken, subscribeToRealtimeSession } from "../../lib/realtime-session";
import { apiRequest } from "../../lib/api";

const RealtimeContext = createContext({ connectionState: "disconnected" });

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000";

export const useRealtimeConnection = () => useContext(RealtimeContext);

export default function RealtimeNotifications({ children }) {
  const [accessToken, setAccessToken] = useState(() => getRealtimeAccessToken());
  const [connectionState, setConnectionState] = useState("disconnected");
  const [notifications, setNotifications] = useState([]);
  const [showRealtimeBookingToasts, setShowRealtimeBookingToasts] = useState(true);

  useEffect(() => subscribeToRealtimeSession(setAccessToken), []);

  useEffect(() => {
    const onPreferencesUpdated = (event) => {
      setShowRealtimeBookingToasts(event.detail?.realtimeBookingToasts !== false);
    };
    window.addEventListener("notification-preferences-updated", onPreferencesUpdated);
    if (!accessToken) {
      setConnectionState("disconnected");
      setShowRealtimeBookingToasts(true);
      return () => window.removeEventListener("notification-preferences-updated", onPreferencesUpdated);
    }

    let active = true;
    apiRequest("/notifications/preferences", { token: accessToken })
      .then((result) => {
        if (active) setShowRealtimeBookingToasts(result.data.preferences.realtimeBookingToasts !== false);
      })
      .catch(() => {
        if (active) setShowRealtimeBookingToasts(true);
      });
    return () => {
      active = false;
      window.removeEventListener("notification-preferences-updated", onPreferencesUpdated);
    };
  }, [accessToken]);

  useEffect(() => {
    if (!accessToken) {
      setConnectionState("disconnected");
      return undefined;
    }

    const socket = io(API_URL, {
      transports: ["websocket", "polling"],
      withCredentials: true,
      auth: { accessToken },
      reconnection: true,
      reconnectionAttempts: 8,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 10000
    });

    const onConnect = () => setConnectionState("connected");
    const onDisconnect = () => setConnectionState("reconnecting");
    const onConnectError = () => setConnectionState("error");

    const addNotification = (type, payload) => {
      if (!showRealtimeBookingToasts) return;
      const booking = payload?.booking;
      if (!booking?.id) return;
      const notification = {
        id: payload.eventId || `${type}-${booking.id}-${booking.status || "created"}`,
        type,
        title: type === "created" ? "New booking" : "Booking updated",
        message: type === "created"
          ? `A booking for ${booking.service?.title || "a service"} was created.`
          : `Booking for ${booking.service?.title || "a service"} is now ${String(booking.status || "updated").replaceAll("_", " ")}.`,
        createdAt: new Date().toISOString()
      };
      setNotifications((current) => current.some((item) => item.id === notification.id)
        ? current
        : [notification, ...current].slice(0, 5));
    };

    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);
    socket.on("connect_error", onConnectError);
    socket.on("booking:created", (payload) => addNotification("created", payload));
    socket.on("booking:status_updated", (payload) => addNotification("updated", payload));

    return () => {
      socket.removeAllListeners();
      socket.disconnect();
    };
  }, [accessToken, showRealtimeBookingToasts]);

  const value = useMemo(() => ({ connectionState }), [connectionState]);

  return (
    <RealtimeContext.Provider value={value}>
      {children}
      <aside
        aria-label="Booking notifications"
        aria-live="polite"
        className="fixed right-4 top-4 z-50 flex w-[min(24rem,calc(100vw-2rem))] flex-col gap-2"
      >
        {notifications.map((notification) => (
          <article
            key={notification.id}
            className="rounded-xl border border-slate-200 bg-white p-4 shadow-lg"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-slate-900">{notification.title}</p>
                <p className="mt-1 text-sm leading-6 text-slate-600">{notification.message}</p>
                <p className="mt-2 text-xs text-slate-400">
                  {new Date(notification.createdAt).toLocaleTimeString()}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setNotifications((current) => current.filter((item) => item.id !== notification.id))}
                aria-label="Dismiss notification"
                className="rounded-md px-2 py-1 text-slate-500 hover:bg-slate-100"
              >
                ×
              </button>
            </div>
          </article>
        ))}
      </aside>
    </RealtimeContext.Provider>
  );
}
