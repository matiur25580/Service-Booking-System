"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useAuth } from "./AuthProvider";

export default function AuthForm({ mode }) {
  const isRegister = mode === "register";
  const router = useRouter();
  const { login, register, status } = useAuth();
  const [form, setForm] = useState({ name: "", email: "", password: "", role: "customer" });
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const update = (event) => setForm((current) => ({ ...current, [event.target.name]: event.target.value }));

  const submit = async (event) => {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      if (isRegister) {
        await register({ name: form.name, email: form.email, password: form.password, role: form.role });
      } else {
        await login({ email: form.email, password: form.password });
      }
      router.replace("/account");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSubmitting(false);
    }
  };

  if (status === "loading") {
    return <p className="text-sm text-slate-500" role="status">Checking your session…</p>;
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      {isRegister && (
        <>
          <div>
            <label htmlFor="name" className="mb-2 block text-sm font-medium text-slate-700">Full name</label>
            <input id="name" name="name" value={form.name} onChange={update} required minLength={2} maxLength={80} autoComplete="name" className="w-full rounded-xl border border-slate-300 px-4 py-3 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100" />
          </div>
          <div>
            <label htmlFor="role" className="mb-2 block text-sm font-medium text-slate-700">I want to join as</label>
            <select id="role" name="role" value={form.role} onChange={update} className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3">
              <option value="customer">Customer</option>
              <option value="provider">Service provider</option>
            </select>
          </div>
        </>
      )}
      <div>
        <label htmlFor="email" className="mb-2 block text-sm font-medium text-slate-700">Email address</label>
        <input id="email" name="email" type="email" value={form.email} onChange={update} required maxLength={254} autoComplete="email" className="w-full rounded-xl border border-slate-300 px-4 py-3 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100" />
      </div>
      <div>
        <label htmlFor="password" className="mb-2 block text-sm font-medium text-slate-700">Password</label>
        <input id="password" name="password" type="password" value={form.password} onChange={update} required minLength={isRegister ? 8 : 1} maxLength={72} autoComplete={isRegister ? "new-password" : "current-password"} className="w-full rounded-xl border border-slate-300 px-4 py-3 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100" />
        {isRegister && <p className="mt-1 text-xs text-slate-500">Use at least 8 characters.</p>}
      </div>
      {error && <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      <button type="submit" disabled={submitting} className="w-full rounded-xl bg-indigo-600 px-5 py-3 font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60">
        {submitting ? "Please wait…" : isRegister ? "Create account" : "Sign in"}
      </button>
      <p className="text-center text-sm text-slate-600">
        {isRegister ? "Already have an account?" : "New to Service Booking?"}{" "}
        <Link className="font-semibold text-indigo-600 hover:text-indigo-700" href={isRegister ? "/login" : "/register"}>
          {isRegister ? "Sign in" : "Create an account"}
        </Link>
      </p>
    </form>
  );
}
