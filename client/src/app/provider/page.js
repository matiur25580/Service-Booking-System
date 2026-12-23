"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "../../components/auth/AuthProvider";
import { apiRequest } from "../../lib/api";

const initialService = {
  title: "",
  description: "",
  categoryId: "",
  priceAmount: "1200",
  currency: "INR",
  durationMinutes: "30"
};

function localDateTimeValue(date) {
  const pad = (value) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function nextAlignedWindow() {
  const start = new Date(Date.now() + 60 * 60 * 1000);
  start.setSeconds(0, 0);
  start.setMinutes(Math.ceil(start.getMinutes() / 15) * 15);
  const end = new Date(start.getTime() + 60 * 60 * 1000);
  return { startAt: localDateTimeValue(start), endAt: localDateTimeValue(end) };
}

export default function ProviderDashboardPage() {
  const router = useRouter();
  const { user, accessToken, status } = useAuth();
  const [categories, setCategories] = useState([]);
  const [services, setServices] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [serviceForm, setServiceForm] = useState(initialService);
  const [availability, setAvailability] = useState(nextAlignedWindow);
  const [availabilityService, setAvailabilityService] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (status === "unauthenticated") router.replace("/login");
    if (status === "authenticated" && user?.role !== "provider") router.replace("/account");
  }, [status, user, router]);

  async function loadWorkspace() {
    const [categoryResult, serviceResult, bookingResult] = await Promise.all([
      apiRequest("/categories"),
      apiRequest("/services/mine", { token: accessToken }),
      apiRequest("/bookings/mine?limit=30", { token: accessToken })
    ]);
    setCategories(categoryResult.data.categories || []);
    setServices(serviceResult.data.services || []);
    setBookings(bookingResult.data.bookings || []);
    setAvailabilityService((current) => current || serviceResult.data.services?.find((item) => item.status === "active")?._id || "");
  }

  useEffect(() => {
    if (status !== "authenticated" || user?.role !== "provider" || !accessToken) return;
    let active = true;
    Promise.all([
      apiRequest("/categories"),
      apiRequest("/services/mine", { token: accessToken }),
      apiRequest("/bookings/mine?limit=30", { token: accessToken })
    ]).then(([categoryResult, serviceResult, bookingResult]) => {
      if (!active) return;
      setCategories(categoryResult.data.categories || []);
      setServices(serviceResult.data.services || []);
      setBookings(bookingResult.data.bookings || []);
      setAvailabilityService(serviceResult.data.services?.find((item) => item.status === "active")?._id || "");
    }).catch((requestError) => { if (active) setError(requestError.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [status, user, accessToken]);

  async function submitService(event) {
    event.preventDefault();
    setBusy(true); setError(""); setMessage("");
    try {
      const result = await apiRequest("/services", {
        method: "POST",
        token: accessToken,
        body: JSON.stringify({
          ...serviceForm,
          priceAmount: Number(serviceForm.priceAmount),
          durationMinutes: Number(serviceForm.durationMinutes)
        })
      });
      setMessage(result.message || "Service submitted for admin review.");
      setServiceForm(initialService);
      await loadWorkspace();
    } catch (requestError) { setError(requestError.message); }
    finally { setBusy(false); }
  }

  async function submitAvailability(event) {
    event.preventDefault();
    setBusy(true); setError(""); setMessage("");
    try {
      const result = await apiRequest("/availability", {
        method: "POST",
        token: accessToken,
        body: JSON.stringify({
          serviceId: availabilityService,
          startAt: new Date(availability.startAt).toISOString(),
          endAt: new Date(availability.endAt).toISOString()
        })
      });
      setMessage(result.message || "Availability slots created.");
    } catch (requestError) { setError(requestError.message); }
    finally { setBusy(false); }
  }

  async function updateBooking(bookingId, nextStatus) {
    setBusy(true); setError(""); setMessage("");
    try {
      const result = await apiRequest(`/bookings/${bookingId}/status`, {
        method: "PATCH",
        token: accessToken,
        body: JSON.stringify({ status: nextStatus })
      });
      setMessage(result.message || "Booking status updated.");
      await loadWorkspace();
    } catch (requestError) { setError(requestError.message); }
    finally { setBusy(false); }
  }

  if (status !== "authenticated" || user?.role !== "provider" || loading) {
    return <main className="mx-auto max-w-5xl px-5 py-16 text-slate-600">Loading provider workspace…</main>;
  }

  return (
    <main className="min-h-screen bg-slate-50 px-5 py-12">
      <section className="mx-auto max-w-5xl">
        <Link href="/account" className="text-sm font-semibold text-indigo-600">← My account</Link>
        <h1 className="mt-5 text-3xl font-bold text-slate-900">Provider workspace</h1>
        <p className="mt-2 text-slate-600">Manage your service listings, availability, and customer bookings.</p>
        <Link href="/provider/verification" className="mt-4 inline-flex rounded-lg border border-indigo-200 bg-indigo-50 px-4 py-2 text-sm font-semibold text-indigo-700">Manage provider verification</Link>
        {error && <p role="alert" className="mt-5 rounded-lg bg-red-50 p-4 text-sm text-red-700">{error}</p>}
        {message && <p role="status" className="mt-5 rounded-lg bg-emerald-50 p-4 text-sm text-emerald-700">{message}</p>}

        <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-6">
          <h2 className="text-xl font-bold text-slate-900">Create a service listing</h2>
          <p className="mt-1 text-sm text-slate-500">New listings are submitted for admin review before publication.</p>
          <form onSubmit={submitService} className="mt-5 grid gap-4 sm:grid-cols-2">
            <label className="grid gap-1 text-sm font-medium text-slate-700 sm:col-span-2">Service title
              <input required minLength={4} maxLength={120} value={serviceForm.title} onChange={(event) => setServiceForm({ ...serviceForm, title: event.target.value })} className="rounded-lg border border-slate-300 px-3 py-2" placeholder="Home plumbing repair" />
            </label>
            <label className="grid gap-1 text-sm font-medium text-slate-700 sm:col-span-2">Description
              <textarea required minLength={20} maxLength={3000} value={serviceForm.description} onChange={(event) => setServiceForm({ ...serviceForm, description: event.target.value })} className="rounded-lg border border-slate-300 px-3 py-2" rows={3} placeholder="Describe the service you provide" />
            </label>
            <label className="grid gap-1 text-sm font-medium text-slate-700">Category
              <select required value={serviceForm.categoryId} onChange={(event) => setServiceForm({ ...serviceForm, categoryId: event.target.value })} className="rounded-lg border border-slate-300 px-3 py-2">
                <option value="">Choose a category</option>
                {categories.map((category) => <option key={category._id} value={category._id}>{category.name}</option>)}
              </select>
            </label>
            <label className="grid gap-1 text-sm font-medium text-slate-700">Price
              <input required type="number" min="0" step="0.01" value={serviceForm.priceAmount} onChange={(event) => setServiceForm({ ...serviceForm, priceAmount: event.target.value })} className="rounded-lg border border-slate-300 px-3 py-2" />
            </label>
            <label className="grid gap-1 text-sm font-medium text-slate-700">Currency
              <select value={serviceForm.currency} onChange={(event) => setServiceForm({ ...serviceForm, currency: event.target.value })} className="rounded-lg border border-slate-300 px-3 py-2">
                {["INR", "USD", "GBP", "EUR"].map((currency) => <option key={currency}>{currency}</option>)}
              </select>
            </label>
            <label className="grid gap-1 text-sm font-medium text-slate-700">Duration (minutes)
              <select value={serviceForm.durationMinutes} onChange={(event) => setServiceForm({ ...serviceForm, durationMinutes: event.target.value })} className="rounded-lg border border-slate-300 px-3 py-2">
                {[15, 30, 45, 60, 90, 120].map((duration) => <option key={duration} value={duration}>{duration}</option>)}
              </select>
            </label>
            <div className="sm:col-span-2"><button disabled={busy} className="rounded-lg bg-indigo-600 px-5 py-3 text-sm font-semibold text-white disabled:opacity-60">{busy ? "Saving…" : "Submit service for review"}</button></div>
          </form>
        </section>

        <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-6">
          <h2 className="text-xl font-bold text-slate-900">My services</h2>
          <div className="mt-4 divide-y divide-slate-100">
            {services.map((service) => <article key={service._id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div><h3 className="font-semibold text-slate-900">{service.title}</h3><p className="text-sm text-slate-500">{service.category?.name || "Category"} · {service.currency} {service.priceAmount} · {service.durationMinutes} min</p></div>
              <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold capitalize text-slate-700">{service.status?.replaceAll("_", " ")}</span>
            </article>)}
            {!services.length && <p className="py-3 text-sm text-slate-500">You have not submitted any services yet.</p>}
          </div>
        </section>

        <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-6">
          <h2 className="text-xl font-bold text-slate-900">Publish availability</h2>
          <p className="mt-1 text-sm text-slate-500">Only active, approved services can receive availability.</p>
          <form onSubmit={submitAvailability} className="mt-5 grid gap-4 sm:grid-cols-3">
            <label className="grid gap-1 text-sm font-medium text-slate-700 sm:col-span-3">Active service
              <select required value={availabilityService} onChange={(event) => setAvailabilityService(event.target.value)} className="rounded-lg border border-slate-300 px-3 py-2">
                <option value="">Choose an active service</option>
                {services.filter((service) => service.status === "active").map((service) => <option key={service._id} value={service._id}>{service.title}</option>)}
              </select>
            </label>
            <label className="grid gap-1 text-sm font-medium text-slate-700">Start
              <input required type="datetime-local" value={availability.startAt} onChange={(event) => setAvailability({ ...availability, startAt: event.target.value })} className="rounded-lg border border-slate-300 px-3 py-2" />
            </label>
            <label className="grid gap-1 text-sm font-medium text-slate-700">End
              <input required type="datetime-local" value={availability.endAt} onChange={(event) => setAvailability({ ...availability, endAt: event.target.value })} className="rounded-lg border border-slate-300 px-3 py-2" />
            </label>
            <div className="flex items-end"><button disabled={busy || !availabilityService} className="rounded-lg bg-indigo-600 px-5 py-3 text-sm font-semibold text-white disabled:opacity-60">Publish availability</button></div>
          </form>
        </section>

        <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-6">
          <h2 className="text-xl font-bold text-slate-900">Customer bookings</h2>
          <div className="mt-4 divide-y divide-slate-100">
            {bookings.map((booking) => <article key={booking._id} className="py-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div><h3 className="font-semibold text-slate-900">{booking.service?.title || "Service booking"}</h3><p className="mt-1 text-sm text-slate-500">Customer: {booking.customer?.name || "Customer"} · {new Date(booking.startAt).toLocaleString()}</p></div>
                <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold capitalize text-slate-700">{booking.status?.replaceAll("_", " ")}</span>
              </div>
              {booking.status === "pending" && <div className="mt-3 flex gap-2"><button disabled={busy} onClick={() => updateBooking(booking._id, "confirmed")} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white">Confirm booking</button><button disabled={busy} onClick={() => updateBooking(booking._id, "rejected")} className="rounded-lg border border-red-300 px-4 py-2 text-sm font-semibold text-red-700">Reject booking</button></div>}
              {booking.status === "confirmed" && <button disabled={busy} onClick={() => updateBooking(booking._id, "on_the_way")} className="mt-3 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white">Mark on the way</button>}
              {booking.status === "on_the_way" && <button disabled={busy} onClick={() => updateBooking(booking._id, "in_progress")} className="mt-3 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white">Start service</button>}
              {booking.status === "in_progress" && <button disabled={busy} onClick={() => updateBooking(booking._id, "completed")} className="mt-3 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white">Complete service</button>}
            </article>)}
            {!bookings.length && <p className="py-3 text-sm text-slate-500">No customer bookings yet.</p>}
          </div>
        </section>
      </section>
    </main>
  );
}
