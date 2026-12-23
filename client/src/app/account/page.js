"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useAuth } from "../../components/auth/AuthProvider";

export default function AccountPage() {
  const router = useRouter();
  const { user, status, logout } = useAuth();

  useEffect(() => {
    if (status === "unauthenticated") router.replace("/login");
  }, [status, router]);

  if (status !== "authenticated" || !user) {
    return <main className="mx-auto max-w-3xl px-6 py-20 text-slate-600">Loading your account…</main>;
  }

  const signOut = async () => {
    await logout();
    router.replace("/");
  };

  return (
    <main className="min-h-screen bg-slate-50 px-5 py-16">
      <section className="mx-auto max-w-3xl rounded-3xl border border-slate-200 bg-white p-8 shadow-sm sm:p-10">
        <p className="text-sm font-semibold uppercase tracking-wider text-indigo-600">Your account</p>
        <h1 className="mt-3 text-3xl font-bold text-slate-900">Hello, {user.name}</h1>
        <p className="mt-2 text-slate-600">{user.email}</p>
        <div className="mt-8 rounded-2xl bg-slate-50 p-5">
          <p className="text-sm text-slate-500">Account role</p>
          <p className="mt-1 font-semibold capitalize text-slate-900">{user.role}</p>
        </div>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link href="/account/bookings" className="rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white hover:bg-indigo-700">My bookings</Link>\n          <Link href="/notifications" className="rounded-xl border border-indigo-200 bg-indigo-50 px-5 py-3 text-sm font-semibold text-indigo-800 hover:bg-indigo-100">Notifications</Link>
          {user.role === "provider" && <Link href="/provider" className="rounded-xl bg-slate-900 px-5 py-3 text-sm font-semibold text-white hover:bg-slate-700">Provider workspace</Link>}
          {user.role === "admin" && <Link href="/admin" className="rounded-xl bg-slate-900 px-5 py-3 text-sm font-semibold text-white hover:bg-slate-700">Admin dashboard</Link>}
          {user.role === "customer" && <Link href="/services" className="rounded-xl border border-slate-300 px-5 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50">Browse services</Link>}
          <Link href="/" className="rounded-xl border border-slate-300 px-5 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50">Back to home</Link>
          <button onClick={signOut} className="rounded-xl bg-slate-900 px-5 py-3 text-sm font-semibold text-white hover:bg-slate-700">Sign out</button>
        </div>
      </section>
    </main>
  );
}
