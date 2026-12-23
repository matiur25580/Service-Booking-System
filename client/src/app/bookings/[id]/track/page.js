"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { io } from "socket.io-client";
import { useAuth } from "../../../../components/auth/AuthProvider";
import { apiRequest } from "../../../../lib/api";

const ProviderMap = dynamic(() => import("../../../../components/maps/ProviderMap"), {
  ssr: false,
  loading: () => <div className="h-[360px] animate-pulse rounded-2xl bg-slate-100" />
});
const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000";

export default function TrackBookingPage() {
  const { id } = useParams();
  const router = useRouter();
  const { user, accessToken, status } = useAuth();
  const [location, setLocation] = useState(null);
  const [bookingStatus, setBookingStatus] = useState("");
  const [message, setMessage] = useState("Waiting for the provider to share their location…");

  useEffect(() => {
    if (status === "unauthenticated") router.replace("/login");
  }, [status, router]);

  useEffect(() => {
    if (status !== "authenticated" || !accessToken || !id) return;
    let active = true;
    const loadLocation = async () => {
      try {
        const result = await apiRequest(`/bookings/${id}/location`, { token: accessToken });
        if (!active) return;
        setLocation(result.data.location);
        setBookingStatus(result.data.status);
        setMessage("");
      } catch (error) {
        if (active) setMessage(error.message);
      }
    };
    loadLocation();
    const refreshTimer = setInterval(loadLocation, 30000);

    const socket = io(API_URL, {
      auth: { accessToken },
      withCredentials: true,
      transports: ["websocket", "polling"]
    });
    socket.on("booking:provider_location", (payload) => {
      if (payload?.bookingId !== id || !payload.location) return;
      setLocation(payload.location);
      setMessage("");
    });
    socket.on("booking:provider_location_cleared", (payload) => {
      if (payload?.bookingId !== id) return;
      setLocation(null);
      setMessage("The provider stopped sharing their location.");
    });
    socket.on("booking:status_updated", (payload) => {
      if (payload?.booking?.id === id) {
        setBookingStatus(payload.booking.status);
        if (["completed", "cancelled", "rejected"].includes(payload.booking.status)) {
          setMessage("This booking has ended. Live tracking is no longer available.");
          setLocation(null);
        }
      }
    });
    return () => {
      active = false;
      clearInterval(refreshTimer);
      socket.disconnect();
    };
  }, [status, accessToken, id]);

  if (status !== "authenticated" || user?.role !== "customer") {
    return <main className="mx-auto max-w-3xl px-5 py-16 text-slate-600">Loading secure tracking…</main>;
  }

  return (
    <main className="min-h-screen bg-slate-50 px-5 py-12">
      <section className="mx-auto max-w-4xl">
        <Link href="/account/bookings" className="text-sm font-semibold text-indigo-600">← My bookings</Link>
        <h1 className="mt-5 text-3xl font-bold text-slate-900">Track your provider</h1>
        <p className="mt-2 text-slate-600">The map displays the latest location the provider has chosen to share with you.</p>
        {bookingStatus && <p className="mt-4 text-sm font-medium capitalize text-slate-700">Booking status: {bookingStatus.replaceAll("_", " ")}</p>}
        <div className="mt-7 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
          {location ? (
            <>
              <ProviderMap location={location} />
              <p className="mt-3 text-xs text-slate-500">
                Last updated: {new Date(location.updatedAt).toLocaleString()}
                {location.accuracy ? ` · GPS accuracy approx. ${Math.round(location.accuracy)} m` : ""}
              </p>
            </>
          ) : (
            <div className="flex min-h-48 items-center justify-center rounded-xl bg-slate-100 p-6 text-center text-sm text-slate-600" role="status">{message || "Waiting for location updates…"}</div>
          )}
        </div>
      </section>
    </main>
  );
}
