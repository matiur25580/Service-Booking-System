"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import MarketplaceNav from "../../../components/marketplace/MarketplaceNav";
import { useAuth } from "../../../components/auth/AuthProvider";
import { apiRequest } from "../../../lib/api";

const DAY_MS = 24 * 60 * 60 * 1000;
const SLOT_MS = 15 * 60 * 1000;

function localDateValue(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

const BOOKING_IDEMPOTENCY_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;

function getBookingIntentKey(serviceId, startAt) {
  const storageKey = `booking-idempotency:${serviceId}:${startAt}`;
  try {
    const saved = JSON.parse(sessionStorage.getItem(storageKey) || "null");
    if (typeof saved?.key === "string"
      && Number.isFinite(saved.createdAt)
      && Date.now() - saved.createdAt < BOOKING_IDEMPOTENCY_RETENTION_MS) {
      return { key: saved.key, storageKey };
    }
  } catch {
    // Storage can be unavailable in restricted browser contexts; the in-memory
    // key below still protects retries while this page remains mounted.
  }

  const key = crypto.randomUUID();
  try {
    sessionStorage.setItem(storageKey, JSON.stringify({ key, createdAt: Date.now() }));
  } catch {
    // Continue with the in-memory key when session storage is unavailable.
  }
  return { key, storageKey };
}

function validStartSlots(slots, durationMinutes) {
  const byStart = new Map(slots.map((slot) => [new Date(slot.startAt).getTime(), slot]));
  const required = durationMinutes / 15;
  return slots.filter((slot) => new Date(slot.startAt).getTime() > Date.now()).filter((slot) => {
    const start = new Date(slot.startAt).getTime();
    return Array.from({ length: required }, (_, index) => byStart.get(start + index * SLOT_MS)).every(Boolean);
  });
}

export default function ServiceDetailsPage() {
  const { id } = useParams();
  const router = useRouter();
  const { user, accessToken, status } = useAuth();
  const [service, setService] = useState(null);
  const [date, setDate] = useState(localDateValue(new Date(Date.now() + DAY_MS)));
  const [slots, setSlots] = useState([]);
  const [selectedStart, setSelectedStart] = useState("");
  const [loading, setLoading] = useState(true);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [booking, setBooking] = useState(false);
  const bookingIntentKey = useRef(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    apiRequest(`/services/${id}`)
      .then((result) => { if (active) setService(result.data.service); })
      .catch((requestError) => { if (active) setError(requestError.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [id]);

  useEffect(() => {
    if (!service?._id || !date) return;
    let active = true;
    setSlotsLoading(true);
    setSlots([]);
    setSelectedStart("");
    setError("");
    const from = new Date(`${date}T00:00:00`);
    const to = new Date(from.getTime() + DAY_MS);
    const query = new URLSearchParams({ serviceId: service._id, from: from.toISOString(), to: to.toISOString() });
    apiRequest(`/availability?${query.toString()}`)
      .then((result) => {
        if (active) setSlots(validStartSlots(result.data.slots || [], service.durationMinutes));
      })
      .catch((requestError) => { if (active) setError(requestError.message); })
      .finally(() => { if (active) setSlotsLoading(false); });
    return () => { active = false; };
  }, [service, date]);

  const minDate = useMemo(() => localDateValue(new Date()), []);
  const maxDate = useMemo(() => localDateValue(new Date(Date.now() + 7 * DAY_MS)), []);
  const isCustomer = status === "authenticated" && user?.role === "customer";

  async function submitBooking() {
    if (!selectedStart) return;
    if (!isCustomer) {
      router.push(status === "authenticated" ? "/account" : "/login");
      return;
    }
    setBooking(true);
    setError("");
    try {
      const intent = `${service._id}:${selectedStart}`;
      if (!bookingIntentKey.current || bookingIntentKey.current.intent !== intent) {
        bookingIntentKey.current = { intent, ...getBookingIntentKey(service._id, selectedStart) };
      }
      await apiRequest("/bookings", {
        method: "POST",
        token: accessToken,
        headers: { "Idempotency-Key": bookingIntentKey.current.key },
        body: JSON.stringify({ serviceId: service._id, startAt: selectedStart })
      });
      try {
        sessionStorage.removeItem(bookingIntentKey.current.storageKey);
      } catch {
        // The seven-day storage expiry is the fallback cleanup mechanism.
      }
      bookingIntentKey.current = null;
      router.push("/account/bookings");
    } catch (requestError) {
      setError(requestError.message);
      if (requestError.status === 409 && requestError.message.includes("Idempotency-Key")) {
        router.push("/account/bookings");
        return;
      }
      if (requestError.status === 409) {
        setSelectedStart("");
        const from = new Date(`${date}T00:00:00`);
        const to = new Date(from.getTime() + DAY_MS);
        const query = new URLSearchParams({ serviceId: service._id, from: from.toISOString(), to: to.toISOString() });
        apiRequest(`/availability?${query.toString()}`).then((result) => setSlots(validStartSlots(result.data.slots || [], service.durationMinutes))).catch(() => {});
      }
    } finally {
      setBooking(false);
    }
  }

  return (
    <main className="min-h-screen bg-slate-50">
      <MarketplaceNav />
      <section className="mx-auto max-w-5xl px-5 py-10">
        <Link href="/services" className="text-sm font-semibold text-indigo-600 hover:text-indigo-700">← Browse services</Link>
        {loading ? <p className="py-20 text-center text-slate-500">Loading service details…</p> : !service ? (
          <div className="mt-8 rounded-2xl bg-white p-8 text-slate-600">{error || "This service could not be found."}</div>
        ) : (
          <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(300px,0.8fr)]">
            <div>
              <div className="rounded-3xl bg-gradient-to-br from-indigo-100 via-slate-100 to-sky-100 p-8 sm:p-12">
                <span className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-indigo-700">{service.category?.name || "Local service"}</span>
                <h1 className="mt-6 max-w-2xl text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl">{service.title}</h1>
                <p className="mt-4 max-w-2xl leading-7 text-slate-600">{service.description}</p>
              </div>
              <div className="mt-5 rounded-2xl border border-slate-200 bg-white p-6">
                <h2 className="text-lg font-bold text-slate-900">Service information</h2>
                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                  <div><p className="text-xs text-slate-500">Provider</p><p className="mt-1 font-semibold text-slate-900">{service.provider?.name || "Local professional"}{service.provider?.isVerified && <span className="ml-2 text-sm font-semibold text-emerald-700">✓ Verified</span>}</p></div>
                  <div><p className="text-xs text-slate-500">Duration</p><p className="mt-1 font-semibold text-slate-900">{service.durationMinutes} minutes</p></div>
                  <div><p className="text-xs text-slate-500">Service price</p><p className="mt-1 text-xl font-bold text-slate-900">{service.currency} {Number(service.priceAmount).toLocaleString()}</p></div>
                  <div><p className="text-xs text-slate-500">Listing status</p><p className="mt-1 font-semibold capitalize text-emerald-700">{service.status}</p></div>
                </div>
              </div>
            </div>
            <aside className="h-fit rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <h2 className="text-xl font-bold text-slate-900">Choose a time</h2>
              <p className="mt-1 text-sm leading-6 text-slate-500">Select a date and an available start time. Your booking will be sent to the provider for confirmation.</p>
              <label className="mt-5 block">
                <span className="mb-2 block text-sm font-semibold text-slate-700">Booking date</span>
                <input type="date" value={date} min={minDate} max={maxDate} onChange={(event) => setDate(event.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-3 text-sm" />
              </label>
              <div className="mt-5">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-slate-700">Available start times</span>
                  <span className="text-xs text-slate-400">{slots.length} available</span>
                </div>
                {slotsLoading ? <p role="status" className="py-8 text-center text-sm text-slate-500">Checking availability…</p> : slots.length ? (
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    {slots.map((slot) => {
                      const value = new Date(slot.startAt).toISOString();
                      const selected = selectedStart === value;
                      return <button key={slot._id} type="button" onClick={() => setSelectedStart(value)} aria-pressed={selected} className={`rounded-lg border px-3 py-2.5 text-sm font-semibold ${selected ? "border-indigo-600 bg-indigo-50 text-indigo-700" : "border-slate-200 text-slate-700 hover:border-indigo-400"}`}>{new Date(slot.startAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</button>;
                    })}
                  </div>
                ) : <p className="mt-3 rounded-xl bg-slate-50 p-4 text-sm text-slate-500">No complete time window is available for this date. Try another date.</p>}
              </div>
              {error && <p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
              <button type="button" disabled={!selectedStart || booking || slotsLoading} onClick={submitBooking} className="mt-5 w-full rounded-xl bg-indigo-600 px-4 py-3 font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50">{booking ? "Sending request…" : isCustomer ? "Request booking" : status === "authenticated" ? "Customer account required" : "Sign in to book"}</button>
              <p className="mt-3 text-center text-xs leading-5 text-slate-500">No payment is collected here. The provider must confirm your request.</p>
            </aside>
          </div>
        )}
      </section>
    </main>
  );
}
