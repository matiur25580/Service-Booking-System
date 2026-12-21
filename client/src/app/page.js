"use client";

import Link from "next/link";
import { useAuth } from "../components/auth/AuthProvider";

const highlights = [
  {
    title: "Find trusted professionals",
    description: "Explore local service providers and compare the services they offer."
  },
  {
    title: "Book with confidence",
    description: "Choose an available time slot and keep your booking details in one place."
  },
  {
    title: "Stay up to date",
    description: "Follow booking progress with real-time status updates as the service develops."
  }
];

export default function HomePage() {
  const { user, status, logout } = useAuth();

  const signOut = async () => logout();

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <nav className="mx-auto flex max-w-6xl items-center justify-between px-6 py-6">
        <Link href="/" className="text-lg font-bold tracking-tight">Service Booking</Link>
        <div className="flex items-center gap-3">
          {status === "authenticated" ? (
            <>
              <Link href="/services" className="text-sm font-semibold text-slate-700 hover:text-indigo-600">Explore services</Link>
              <Link href="/account" className="text-sm font-semibold text-slate-700 hover:text-indigo-600">My account</Link>
              <button onClick={signOut} className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white">Sign out</button>
            </>
          ) : status === "loading" ? (
            <span className="text-sm text-slate-500">Checking session…</span>
          ) : (
            <>
              <Link href="/services" className="text-sm font-semibold text-slate-700 hover:text-indigo-600">Explore services</Link>
              <Link href="/login" className="text-sm font-semibold text-slate-700 hover:text-indigo-600">Sign in</Link>
              <Link href="/register" className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700">Create account</Link>
            </>
          )}
        </div>
      </nav>

      <section className="mx-auto flex min-h-[65vh] max-w-6xl flex-col justify-center px-6 py-16">
        <p className="mb-5 text-sm font-semibold uppercase tracking-[0.2em] text-indigo-600">
          Local services, made simpler
        </p>
        <h1 className="max-w-3xl text-4xl font-bold tracking-tight sm:text-6xl">
          Book the right professional, at the right time.
        </h1>
        <p className="mt-6 max-w-2xl text-lg leading-8 text-slate-600">
          Discover reliable local professionals, choose a convenient time, and keep your service bookings organized.
        </p>
        <div className="mt-9 flex flex-wrap gap-3">
          {user ? (
            <>
              <Link href="/services" className="rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white">Browse services</Link>
              <Link href="/account" className="rounded-xl border border-slate-300 px-5 py-3 text-sm font-semibold text-slate-700">Go to my account</Link>
            </>
          ) : (
            <>
              <Link href="/services" className="rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white">Browse services</Link>
              <Link href="/register" className="rounded-xl border border-slate-300 px-5 py-3 text-sm font-semibold text-slate-700">Get started</Link>
              <Link href="/login" className="rounded-xl border border-slate-300 px-5 py-3 text-sm font-semibold text-slate-700">I already have an account</Link>
            </>
          )}
        </div>
        <p className="mt-5 text-sm text-slate-500">Customer · Provider · Admin</p>
      </section>

      <section className="mx-auto grid max-w-6xl gap-5 px-6 pb-20 md:grid-cols-3">
        {highlights.map((item) => (
          <article key={item.title} className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-lg font-semibold">{item.title}</h2>
            <p className="mt-3 leading-7 text-slate-600">{item.description}</p>
          </article>
        ))}
      </section>
    </main>
  );
}
