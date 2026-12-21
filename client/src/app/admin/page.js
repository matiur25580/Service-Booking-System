"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "../../components/auth/AuthProvider";
import { apiRequest } from "../../lib/api";

const labels = {
  totalUsers: "Total users",
  customers: "Customers",
  providers: "Providers",
  activeServices: "Active services",
  pendingServices: "Services awaiting review",
  totalBookings: "Total bookings",
  pendingBookings: "Pending bookings",
  completedBookings: "Completed bookings",
  totalReviews: "Reviews"
};

export default function AdminDashboardPage() {
  const router = useRouter();
  const { user, accessToken, status } = useAuth();
  const [dashboard, setDashboard] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (status === "unauthenticated") router.replace("/login");
    if (status === "authenticated" && user?.role !== "admin") router.replace("/account");
  }, [status, user, router]);

  useEffect(() => {
    if (status !== "authenticated" || user?.role !== "admin" || !accessToken) return;
    let active = true;
    apiRequest("/admin/dashboard", { token: accessToken })
      .then((result) => { if (active) setDashboard(result.data); })
      .catch((requestError) => { if (active) setError(requestError.message); });
    return () => { active = false; };
  }, [status, user, accessToken]);

  if (status !== "authenticated" || user?.role !== "admin") {
    return <main className="px-6 py-16 text-slate-600">Checking admin access…</main>;
  }

  return (
    <main className="min-h-screen bg-slate-50 px-5 py-12">
      <section className="mx-auto max-w-6xl">
        <Link href="/account" className="text-sm font-semibold text-indigo-600">← My account</Link>
        <h1 className="mt-5 text-3xl font-bold text-slate-900">Admin dashboard</h1>
        <p className="mt-2 text-slate-600">Platform activity and service moderation overview.</p>
        {error && <p role="alert" className="mt-5 rounded-lg bg-red-50 p-4 text-red-700">{error}</p>}
        {!dashboard && !error && <p className="mt-8 text-slate-600">Loading platform statistics…</p>}
        {dashboard && <>
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {Object.entries(labels).map(([key, label]) => (
              <article key={key} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <p className="text-sm text-slate-500">{label}</p>
                <p className="mt-2 text-3xl font-bold text-slate-900">{dashboard.stats[key] ?? 0}</p>
              </article>
            ))}
            <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <p className="text-sm text-slate-500">Average rating</p>
              <p className="mt-2 text-3xl font-bold text-slate-900">{Number(dashboard.stats.averageRating || 0).toFixed(1)} / 5</p>
            </article>
          </div>
          <div className="mt-10 rounded-2xl border border-slate-200 bg-white p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-xl font-bold text-slate-900">Recent bookings</h2>
              <Link href="/account/bookings" className="text-sm font-semibold text-indigo-600">View bookings</Link>
            </div>
            <div className="mt-4 divide-y divide-slate-100">
              {dashboard.recentBookings.map((booking) => (
                <div key={booking._id} className="flex flex-wrap justify-between gap-2 py-4 text-sm">
                  <div><p className="font-semibold text-slate-900">{booking.service?.title || "Service"}</p><p className="mt-1 text-slate-500">{booking.customer?.name} → {booking.provider?.name}</p></div>
                  <span className="capitalize text-slate-600">{booking.status.replaceAll("_", " ")}</span>
                </div>
              ))}
              {!dashboard.recentBookings.length && <p className="py-4 text-slate-500">No bookings yet.</p>}
            </div>
          </div>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link href="/services" className="rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white">Browse services</Link>
            <Link href="/account" className="rounded-xl border border-slate-300 px-5 py-3 text-sm font-semibold text-slate-700">Account</Link>
          </div>
        </>}
      </section>
    </main>
  );
}
